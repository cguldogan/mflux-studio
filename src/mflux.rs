use std::collections::{HashMap, HashSet};
use std::path::Path;

use anyhow::{bail, Context, Result};
use serde::{Deserialize, Serialize};
use tokio::process::Command;

use crate::config::AppConfig;

/// Embedded Python introspection script that calls mflux's own `build_capabilities()`
/// and enriches each command with `default_model`, `model_variants`, and HF repo IDs
/// directly from `mflux.models.common.config.model_config.AVAILABLE_MODELS`.
const DISCOVERY_SCRIPT: &str = r#"
import importlib
import json
import sys
from mflux.cli.capabilities import build_capabilities
from mflux.models.common.config.model_config import AVAILABLE_MODELS

caps = build_capabilities()

# Classic mflux-generate (FLUX.1) does not declare FAMILY_MODELS on the module.
FALLBACK_FAMILIES = {
    "mflux-generate": ["schnell", "dev", "krea-dev"],
}

for cmd in caps.get("commands", []):
    name = cmd.get("command", "")
    mod_path = cmd.get("module", "")
    default_model = cmd.get("traits", {}).get("default_model")
    family = []
    try:
        mod = importlib.import_module(mod_path)
        mod_default = getattr(mod, "DEFAULT_MODEL", None)
        if mod_default:
            default_model = mod_default
        mod_family = getattr(mod, "FAMILY_MODELS", None)
        if mod_family:
            family = list(mod_family)
    except Exception:
        pass

    if not family and name in FALLBACK_FAMILIES:
        family = list(FALLBACK_FAMILIES[name])
        if not default_model:
            default_model = family[0]

    if default_model and default_model not in family:
        family = [default_model] + family

    variants = []
    for key in family:
        cfg = AVAILABLE_MODELS.get(key)
        if cfg is not None:
            variants.append({
                "name": key,
                "repo": getattr(cfg, "model_name", None),
                "supports_guidance": getattr(cfg, "supports_guidance", None),
                "mflux_repo_stem": getattr(cfg, "mflux_repo_stem", None),
            })
        else:
            variants.append({
                "name": key,
                "repo": None,
                "supports_guidance": None,
                "mflux_repo_stem": None,
            })

    cmd["default_model"] = default_model
    cmd["model_variants"] = variants

sys.stdout.write(json.dumps(caps) + "\n")
"#;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CapabilitiesPayload {
    pub schema_version: u32,
    pub mflux_version: String,
    pub commands: Vec<CommandSpec>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CommandSpec {
    pub command: String,
    pub module: String,
    pub coverage: String,
    #[serde(default)]
    pub description: Option<String>,
    #[serde(default)]
    pub options: Vec<OptionSpec>,
    #[serde(default)]
    pub traits: HashMap<String, serde_json::Value>,
    #[serde(default)]
    pub default_model: Option<String>,
    #[serde(default)]
    pub model_variants: Vec<ModelVariant>,
    /// Computed by the Rust backend: "text-to-image" or "other"
    #[serde(default)]
    pub category: String,
    /// Computed by the Rust backend: true if any variant repo is present in HF cache
    #[serde(default)]
    pub has_cached_model: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ModelVariant {
    pub name: String,
    #[serde(default)]
    pub repo: Option<String>,
    #[serde(default)]
    pub supports_guidance: Option<bool>,
    #[serde(default)]
    pub mflux_repo_stem: Option<String>,
    #[serde(default)]
    pub cached: bool,
    /// Specific `-q` values whose weights are already present in the local HF cache
    /// (e.g., `"none"` for upstream weights, `"4"`, `"6"`, `"8"`, `"bf16"` for mflux-community repos).
    #[serde(default)]
    pub cached_quantizations: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OptionSpec {
    pub flag: String,
    #[serde(rename = "type")]
    pub value_type: String,
    #[serde(default)]
    pub parser_default: serde_json::Value,
    pub status: String,
    #[serde(default)]
    pub aliases: Vec<String>,
    #[serde(default)]
    pub choices: Option<Vec<String>>,
    #[serde(default)]
    pub required: bool,
    #[serde(default)]
    pub nargs: Option<String>,
    #[serde(default)]
    pub help: Option<String>,
    #[serde(default)]
    pub reason: Option<String>,
    #[serde(default)]
    pub condition: Option<String>,
}

fn default_batch_count() -> u32 {
    1
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GenerateRequest {
    pub command: String,
    pub prompt: String,
    #[serde(default)]
    pub project_id: Option<String>,
    #[serde(default)]
    pub negative_prompt: Option<String>,
    #[serde(default)]
    pub model: Option<String>,
    #[serde(default)]
    pub base_model: Option<String>,
    #[serde(default)]
    pub width: Option<u32>,
    #[serde(default)]
    pub height: Option<u32>,
    #[serde(default)]
    pub steps: Option<u32>,
    #[serde(default)]
    pub guidance: Option<f64>,
    #[serde(default)]
    pub seed: Option<i64>,
    /// Number of images to generate in a single model load (1..=8)
    #[serde(default = "default_batch_count")]
    pub count: u32,
    #[serde(default)]
    pub quantize: Option<String>,
    #[serde(default)]
    pub scheduler: Option<String>,
    #[serde(default)]
    pub compute_precision: Option<String>,
    #[serde(default)]
    pub low_ram: bool,
    #[serde(default)]
    pub vae_tiling: bool,
    #[serde(default)]
    pub small_text_encoder: bool,
    #[serde(default)]
    pub ssd_stream: bool,
    #[serde(default)]
    pub mlx_cache_limit_gb: Option<f64>,
    #[serde(default)]
    pub step_cache_ratio: Option<f64>,
    #[serde(default)]
    pub extra_args: Vec<String>,
}

/// Spawn a command under `arch -arm64` on Apple Silicon macOS so MLX always runs natively
/// even if a parent terminal was launched under Rosetta.
pub fn build_native_command(program: &Path) -> Command {
    if cfg!(all(target_os = "macos", target_arch = "aarch64")) {
        let mut cmd = Command::new("arch");
        cmd.arg("-arm64").arg(program);
        cmd
    } else {
        Command::new(program)
    }
}

pub async fn discover_capabilities(config: &AppConfig) -> Result<CapabilitiesPayload> {
    let python = config.python_bin();
    if !python.exists() {
        bail!(
            "mflux Python interpreter not found at {}. Check --mflux-dir ({}).",
            python.display(),
            config.mflux_dir.display()
        );
    }

    let output = build_native_command(&python)
        .arg("-c")
        .arg(DISCOVERY_SCRIPT)
        .current_dir(&config.mflux_dir)
        .output()
        .await
        .with_context(|| format!("failed to run mflux discovery via {}", python.display()))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        bail!(
            "mflux capability discovery failed (exit {:?}): {}",
            output.status.code(),
            stderr.trim()
        );
    }

    let stdout = String::from_utf8_lossy(&output.stdout);
    let json_start = stdout
        .find('{')
        .context("mflux discovery returned no JSON object")?;
    let mut payload: CapabilitiesPayload = serde_json::from_str(&stdout[json_start..])
        .context("failed to parse mflux capabilities JSON")?;

    let cache_dir = config.resolved_hf_cache_dir();
    let cached_entries = tokio::task::spawn_blocking(move || scan_hf_cache(&cache_dir))
        .await
        .unwrap_or_default();

    for cmd in &mut payload.commands {
        cmd.category = classify_command(cmd).to_string();
        let mut any_cached = false;
        for variant in &mut cmd.model_variants {
            let quants = detect_cached_quantizations(variant, &cached_entries);
            variant.cached = !quants.is_empty();
            variant.cached_quantizations = quants;
            if variant.cached {
                any_cached = true;
            }
        }
        cmd.has_cached_model = any_cached;
    }

    Ok(payload)
}

fn scan_hf_cache(cache_dir: &Path) -> HashSet<String> {
    let mut set = HashSet::new();
    let Ok(entries) = std::fs::read_dir(cache_dir) else {
        return set;
    };
    for entry in entries.flatten() {
        if let Some(name) = entry.file_name().to_str() {
            if let Some(stripped) = name.strip_prefix("models--") {
                set.insert(stripped.to_lowercase());
            }
        }
    }
    set
}

fn detect_cached_quantizations(
    variant: &ModelVariant,
    cached_entries: &HashSet<String>,
) -> Vec<String> {
    let mut found = Vec::new();

    if let Some(stem) = &variant.mflux_repo_stem {
        let stem_lower = stem.to_lowercase();
        for bits in ["8", "6", "5", "4", "3"] {
            let key = format!("mflux-community--{stem_lower}-mflux-q{bits}");
            if cached_entries.contains(&key) {
                found.push(bits.to_string());
            }
        }
        let bf16_key = format!("mflux-community--{stem_lower}-mflux-bf16");
        if cached_entries.contains(&bf16_key) {
            found.push("bf16".to_string());
        }
    }

    if let Some(repo) = &variant.repo {
        let normalized = repo.replace('/', "--").to_lowercase();
        if cached_entries.contains(&normalized) {
            found.push("none".to_string());
        }
    }

    found
}

fn classify_command(cmd: &CommandSpec) -> &'static str {
    let name = cmd.command.as_str();
    if !name.starts_with("mflux-generate") {
        return "other";
    }
    const NON_T2I_SUFFIXES: &[&str] = &[
        "-edit",
        "-controlnet",
        "-fill",
        "-depth",
        "-kontext",
        "-redux",
        "-in-context",
        "-catvton",
    ];
    if NON_T2I_SUFFIXES.iter().any(|pat| name.contains(pat)) {
        return "other";
    }
    let requires_image = cmd.options.iter().any(|opt| {
        opt.required
            && (opt.flag.contains("image")
                || opt.flag.contains("control")
                || opt.flag.contains("mask"))
    });
    if requires_image {
        return "other";
    }
    let supports_prompt = cmd
        .options
        .iter()
        .any(|opt| opt.flag == "--prompt" && opt.status != "ignored" && opt.status != "rejected");
    if supports_prompt {
        "text-to-image"
    } else {
        "other"
    }
}

pub fn option_is_usable(cmd: &CommandSpec, flag: &str) -> bool {
    cmd.options
        .iter()
        .any(|o| o.flag == flag && (o.status == "honored" || o.status == "conditional"))
}

/// Validates the request against the discovered CommandSpec and builds the CLI argument vector.
/// Supports passing multiple `seeds` in one invocation so mflux loads model weights once per batch.
pub fn build_cli_args(
    cmd: &CommandSpec,
    req: &GenerateRequest,
    seeds: &[i64],
    output_template: &str,
) -> Result<Vec<String>> {
    let prompt = req.prompt.trim();
    if prompt.is_empty() {
        bail!("prompt cannot be empty");
    }

    let mut args = Vec::new();

    // --model
    if let Some(model) = req.model.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        if option_is_usable(cmd, "--model") {
            args.push("--model".to_string());
            args.push(model.to_string());
        }
    } else if cmd.command == "mflux-generate" {
        args.push("--model".to_string());
        args.push("schnell".to_string());
    }

    // --base-model
    if let Some(base_model) = req
        .base_model
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        if option_is_usable(cmd, "--base-model") {
            args.push("--base-model".to_string());
            args.push(base_model.to_string());
        }
    }

    // --prompt
    args.push("--prompt".to_string());
    args.push(prompt.to_string());

    // --negative-prompt
    if let Some(neg) = req
        .negative_prompt
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        if option_is_usable(cmd, "--negative-prompt") {
            args.push("--negative-prompt".to_string());
            args.push(neg.to_string());
        }
    }

    // --width / --height
    if let Some(w) = req.width {
        if !(64..=4096).contains(&w) {
            bail!("width must be between 64 and 4096");
        }
        if option_is_usable(cmd, "--width") {
            args.push("--width".to_string());
            args.push(w.to_string());
        }
    }
    if let Some(h) = req.height {
        if !(64..=4096).contains(&h) {
            bail!("height must be between 64 and 4096");
        }
        if option_is_usable(cmd, "--height") {
            args.push("--height".to_string());
            args.push(h.to_string());
        }
    }

    // --steps
    if let Some(steps) = req.steps {
        if !(1..=200).contains(&steps) {
            bail!("steps must be between 1 and 200");
        }
        if option_is_usable(cmd, "--steps") {
            args.push("--steps".to_string());
            args.push(steps.to_string());
        }
    }

    // --guidance
    if let Some(guidance) = req.guidance {
        if option_is_usable(cmd, "--guidance") {
            args.push("--guidance".to_string());
            args.push(format!("{guidance}"));
        }
    }

    // --seed (1 or N seeds in a single invocation)
    if !seeds.is_empty() && option_is_usable(cmd, "--seed") {
        args.push("--seed".to_string());
        for seed in seeds {
            args.push(seed.to_string());
        }
    }

    // --quantize
    if let Some(q) = req
        .quantize
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "auto")
    {
        if option_is_usable(cmd, "--quantize") {
            args.push("--quantize".to_string());
            args.push(q.to_string());
        }
    }

    // --scheduler
    if let Some(sched) = req
        .scheduler
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        if option_is_usable(cmd, "--scheduler") {
            args.push("--scheduler".to_string());
            args.push(sched.to_string());
        }
    }

    // --compute-precision
    if let Some(prec) = req
        .compute_precision
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        if option_is_usable(cmd, "--compute-precision") {
            args.push("--compute-precision".to_string());
            args.push(prec.to_string());
        }
    }

    // Boolean memory/perf flags
    if req.low_ram && option_is_usable(cmd, "--low-ram") {
        args.push("--low-ram".to_string());
    }
    if req.vae_tiling && option_is_usable(cmd, "--vae-tiling") {
        args.push("--vae-tiling".to_string());
    }
    if req.small_text_encoder && option_is_usable(cmd, "--small-text-encoder") {
        args.push("--small-text-encoder".to_string());
    }
    if req.ssd_stream && option_is_usable(cmd, "--ssd-stream") {
        args.push("--ssd-stream".to_string());
    }

    if let Some(limit) = req.mlx_cache_limit_gb {
        if limit > 0.0 && option_is_usable(cmd, "--mlx-cache-limit-gb") {
            args.push("--mlx-cache-limit-gb".to_string());
            args.push(format!("{limit}"));
        }
    }

    if let Some(ratio) = req.step_cache_ratio {
        if ratio > 0.0 && option_is_usable(cmd, "--step-cache-ratio") {
            args.push("--step-cache-ratio".to_string());
            args.push(format!("{ratio}"));
        }
    }

    // Extra CLI args passthrough (block overriding --output)
    let mut skip_next = false;
    for arg in &req.extra_args {
        if skip_next {
            skip_next = false;
            continue;
        }
        if arg == "--output" || arg == "-o" {
            skip_next = true;
            continue;
        }
        if arg.starts_with("--output=") {
            continue;
        }
        args.push(arg.clone());
    }

    // Always write to our managed output path / template
    args.push("--output".to_string());
    args.push(output_template.to_string());

    Ok(args)
}

pub fn format_shell_command(command: &str, args: &[String]) -> String {
    let mut parts = Vec::with_capacity(args.len() + 1);
    parts.push(command.to_string());
    for arg in args {
        if arg
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.' | '/' | ':' | '='))
            && !arg.is_empty()
        {
            parts.push(arg.clone());
        } else {
            let escaped = arg.replace('\'', "'\\''");
            parts.push(format!("'{escaped}'"));
        }
    }
    parts.join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample_cmd(name: &str, flags: &[(&str, &str)]) -> CommandSpec {
        CommandSpec {
            command: name.to_string(),
            module: "mflux.test".to_string(),
            coverage: "full".to_string(),
            description: None,
            options: flags
                .iter()
                .map(|(f, status)| OptionSpec {
                    flag: (*f).to_string(),
                    value_type: "str".to_string(),
                    parser_default: serde_json::Value::Null,
                    status: (*status).to_string(),
                    aliases: vec![],
                    choices: None,
                    required: false,
                    nargs: None,
                    help: None,
                    reason: None,
                    condition: None,
                })
                .collect(),
            traits: HashMap::new(),
            default_model: None,
            model_variants: vec![],
            category: "text-to-image".to_string(),
            has_cached_model: false,
        }
    }

    #[test]
    fn skips_ignored_options_and_protects_output() {
        let cmd = sample_cmd(
            "mflux-generate-z-image-turbo",
            &[
                ("--prompt", "honored"),
                ("--width", "honored"),
                ("--height", "honored"),
                ("--seed", "honored"),
                ("--guidance", "ignored"),
                ("--quantize", "honored"),
                ("--output", "honored"),
            ],
        );
        let req = GenerateRequest {
            command: cmd.command.clone(),
            prompt: "A red fox in snow".to_string(),
            project_id: None,
            negative_prompt: Some("blurry".to_string()),
            model: None,
            base_model: None,
            width: Some(1024),
            height: Some(768),
            steps: None,
            guidance: Some(4.0),
            seed: Some(42),
            count: 2,
            quantize: Some("8".to_string()),
            scheduler: None,
            compute_precision: None,
            low_ram: false,
            vae_tiling: false,
            small_text_encoder: false,
            ssd_stream: false,
            mlx_cache_limit_gb: None,
            step_cache_ratio: None,
            extra_args: vec!["--output".to_string(), "/tmp/evil.png".to_string()],
        };

        let args = build_cli_args(&cmd, &req, &[42, 43], "/out/test_s{seed}.png").unwrap();
        assert!(!args.contains(&"--guidance".to_string()));
        assert!(!args.contains(&"--negative-prompt".to_string()));
        assert!(args.contains(&"--quantize".to_string()));
        assert!(args.contains(&"42".to_string()));
        assert!(args.contains(&"43".to_string()));
        assert_eq!(args.last().unwrap(), "/out/test_s{seed}.png");
    }

    #[test]
    fn detects_per_quantization_cache_levels() {
        let variant = ModelVariant {
            name: "flux2-klein-4b".to_string(),
            repo: Some("black-forest-labs/FLUX.2-klein-4B".to_string()),
            supports_guidance: Some(false),
            mflux_repo_stem: Some("flux2-klein-4b".to_string()),
            cached: false,
            cached_quantizations: vec![],
        };
        let mut cache = HashSet::new();
        cache.insert("black-forest-labs--flux.2-klein-4b".to_string());
        cache.insert("mflux-community--flux2-klein-4b-mflux-q8".to_string());

        let quants = detect_cached_quantizations(&variant, &cache);
        assert_eq!(quants, vec!["8".to_string(), "none".to_string()]);
    }
}
