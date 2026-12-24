use std::path::PathBuf;

use clap::Parser;

#[derive(Parser, Debug, Clone)]
#[command(
    name = "mflux-studio",
    about = "Local web studio for running mflux image generation models"
)]
pub struct AppConfig {
    /// Path to the local mflux repository checkout (with .venv)
    #[arg(
        long,
        env = "MFLUX_DIR",
        default_value = "../mflux"
    )]
    pub mflux_dir: PathBuf,

    /// Optional explicit path to the mflux venv bin directory (defaults to <mflux_dir>/.venv/bin)
    #[arg(long, env = "MFLUX_BIN_DIR")]
    pub mflux_bin_dir: Option<PathBuf>,

    /// Directory where generated images and metadata sidecars are stored
    #[arg(long, env = "MFLUX_OUTPUT_DIR", default_value = "outputs")]
    pub output_dir: PathBuf,

    /// HuggingFace Hub cache directory used to mark locally cached models
    #[arg(long, env = "HF_HUB_CACHE")]
    pub hf_cache_dir: Option<PathBuf>,

    /// Bind host address
    #[arg(long, env = "MFLUX_STUDIO_HOST", default_value = "127.0.0.1")]
    pub host: String,

    /// Bind port
    #[arg(long, env = "MFLUX_STUDIO_PORT", default_value_t = 7860)]
    pub port: u16,
}

impl AppConfig {
    pub fn bin_dir(&self) -> PathBuf {
        self.mflux_bin_dir
            .clone()
            .unwrap_or_else(|| self.mflux_dir.join(".venv").join("bin"))
    }

    pub fn python_bin(&self) -> PathBuf {
        self.bin_dir().join("python")
    }

    pub fn command_bin(&self, command: &str) -> PathBuf {
        self.bin_dir().join(command)
    }

    pub fn resolved_hf_cache_dir(&self) -> PathBuf {
        if let Some(dir) = &self.hf_cache_dir {
            return dir.clone();
        }
        if let Ok(hf_home) = std::env::var("HF_HOME") {
            return PathBuf::from(hf_home).join("hub");
        }
        if let Ok(home) = std::env::var("HOME") {
            return PathBuf::from(home)
                .join(".cache")
                .join("huggingface")
                .join("hub");
        }
        PathBuf::from(".cache/huggingface/hub")
    }
}
