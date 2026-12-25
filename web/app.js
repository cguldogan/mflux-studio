(() => {
  const state = {
    capabilities: null,
    commands: [],
    selectedCommand: null,
    projects: [],
    activeProjectId: "default",
    jobs: new Map(),
    activeJobId: null,
    gallery: [],
    currentStageItem: null,
    modalItem: null,
    editingProjectId: null,
    timerHandle: null,
    activeStartedAt: null,
  };

  const $ = (id) => document.getElementById(id);

  // Elements
  const elMfluxMeta = $("mflux-meta");
  const elProjectSelect = $("project-select");
  const elNewProjectBtn = $("new-project-btn");
  const elManageProjectsBtn = $("manage-projects-btn");
  const elProjectsModal = $("projects-modal");
  const elProjectsCloseBtn = $("projects-close-btn");
  const elCreateProjectForm = $("create-project-form");
  const elNewProjectName = $("new-project-name");
  const elProjectsList = $("projects-list");
  const elSseStatus = $("sse-status");
  const elSseStatusText = $("sse-status-text");
  const elQueuePill = $("queue-pill");
  const elQueuePillText = $("queue-pill-text");
  const elCancelAllBtn = $("cancel-all-btn");
  const elRefreshCapsBtn = $("refresh-caps-btn");

  const elForm = $("gen-form");
  const elShowAllCmds = $("show-all-cmds");
  const elCmdSelect = $("command-select");
  const elCmdDesc = $("command-desc");
  const elVariantField = $("variant-field");
  const elVariantSelect = $("variant-select");
  const elCustomModelField = $("custom-model-field");
  const elCustomModelInput = $("custom-model-input");

  const elPromptInput = $("prompt-input");
  const elNegPromptField = $("neg-prompt-field");
  const elNegPromptInput = $("neg-prompt-input");

  const elWidthInput = $("width-input");
  const elHeightInput = $("height-input");
  const elAspectLabel = $("aspect-label");
  const elSizePresets = $("size-presets");

  const elStepsInput = $("steps-input");
  const elQuantizeField = $("quantize-field");
  const elQuantizeSelect = $("quantize-select");
  const elGuidanceField = $("guidance-field");
  const elGuidanceLabel = $("guidance-label");
  const elGuidanceInput = $("guidance-input");
  const elCountField = $("count-field");
  const elCountInput = $("count-input");
  const elSeedInput = $("seed-input");
  const elRandomSeedBtn = $("random-seed-btn");

  const elLowRamCheck = $("low-ram-check");
  const elVaeTilingCheck = $("vae-tiling-check");
  const elSmallTeCheck = $("small-te-check");
  const elSsdStreamCheck = $("ssd-stream-check");
  const elSchedulerInput = $("scheduler-input");
  const elPrecisionSelect = $("precision-select");
  const elCacheLimitInput = $("cache-limit-input");
  const elStepCacheInput = $("step-cache-input");
  const elBaseModelInput = $("base-model-input");
  const elExtraArgsInput = $("extra-args-input");

  const elCliPreview = $("cli-preview");
  const elCopyCliPreviewBtn = $("copy-cli-preview-btn");
  const elGenerateBtn = $("generate-btn");
  const elRunAllCachedBtn = $("run-all-cached-btn");
  const elRunAllCachedLabel = $("run-all-cached-label");
  const elRunAllCachedCount = $("run-all-cached-count");

  const elCompareModal = $("compare-modal");
  const elCompareCloseBtn = $("compare-close-btn");
  const elCompareCancelBtn = $("compare-cancel-btn");
  const elComparePromptPreview = $("compare-prompt-preview");
  const elCompareSkipBanner = $("compare-skip-banner");
  const elCompareSkipText = $("compare-skip-text");
  const elCompareSelectRemaining = $("compare-select-remaining");
  const elCompareModelList = $("compare-model-list");
  const elCompareSelectedCount = $("compare-selected-count");
  const elCompareSharedSeed = $("compare-shared-seed");
  const elCompareNewProject = $("compare-new-project");
  const elCompareProjectNameField = $("compare-project-name-field");
  const elCompareProjectName = $("compare-project-name");
  const elCompareRunBtn = $("compare-run-btn");

  const elStageBadge = $("stage-status-badge");
  const elStageSubtitle = $("stage-subtitle");
  const elStageTimer = $("stage-timer");
  const elCancelJobBtn = $("cancel-job-btn");
  const elProgressWrap = $("progress-wrap");
  const elProgressFill = $("progress-fill");
  const elProgressStage = $("progress-stage");
  const elProgressPct = $("progress-pct");
  const elPreviewCanvas = $("preview-canvas");
  const elEmptyStage = $("empty-stage");
  const elStageImage = $("stage-image");
  const elStageLoadingOverlay = $("stage-loading-overlay");
  const elStageLoadingStage = $("stage-loading-stage");
  const elStageLoadingPct = $("stage-loading-pct");
  const elStageLoadingElapsed = $("stage-loading-elapsed");
  const elStageFooter = $("stage-footer");
  const elStageMetaPills = $("stage-meta-pills");
  const elStageRemixBtn = $("stage-remix-btn");
  const elStageCopyCliBtn = $("stage-copy-cli-btn");
  const elStageDownloadBtn = $("stage-download-btn");
  const elLogsDrawer = $("logs-drawer");
  const elLogsCount = $("logs-count");
  const elLogsOutput = $("logs-output");

  const elGalleryHeading = $("gallery-heading");
  const elGalleryCount = $("gallery-count");
  const elGallerySearch = $("gallery-search");
  const elClearProjectBtn = $("clear-project-btn");
  const elGalleryGrid = $("gallery-grid");
  const elEmptyGallery = $("empty-gallery");

  const elModal = $("lightbox-modal");
  const elModalClose = $("modal-close-btn");
  const elModalPrevBtn = $("modal-prev-btn");
  const elModalNextBtn = $("modal-next-btn");
  const elModalNavCounter = $("modal-nav-counter");
  const elModalImage = $("modal-image");
  const elModalPrompt = $("modal-prompt");
  const elModalNegWrap = $("modal-neg-wrap");
  const elModalNegPrompt = $("modal-neg-prompt");
  const elModalMetaGrid = $("modal-meta-grid");
  const elModalCli = $("modal-cli");
  const elModalMoveRow = $("modal-move-row");
  const elModalMoveSelect = $("modal-move-select");
  const elModalMoveBtn = $("modal-move-btn");
  const elModalRemixBtn = $("modal-remix-btn");
  const elModalCopyCliBtn = $("modal-copy-cli-btn");
  const elModalDownloadBtn = $("modal-download-btn");
  const elModalDeleteBtn = $("modal-delete-btn");

  const elConfirmModal = $("confirm-modal");
  const elConfirmTitle = $("confirm-title");
  const elConfirmMessage = $("confirm-message");
  const elConfirmCancelBtn = $("confirm-cancel-btn");
  const elConfirmOkBtn = $("confirm-ok-btn");

  const elToast = $("toast");

  let confirmResolver = null;
  function resolveConfirm(result) {
    if (!confirmResolver) return;
    const resolve = confirmResolver;
    confirmResolver = null;
    elConfirmModal.hidden = true;
    resolve(result);
  }

  function showConfirm({ title = "Confirm", message = "", confirmText = "Confirm", cancelText = "Cancel" } = {}) {
    if (confirmResolver) resolveConfirm(false);
    elConfirmTitle.textContent = title;
    elConfirmMessage.textContent = message;
    elConfirmOkBtn.textContent = confirmText;
    elConfirmCancelBtn.textContent = cancelText;
    elConfirmModal.hidden = false;
    requestAnimationFrame(() => elConfirmCancelBtn.focus());
    return new Promise((resolve) => {
      confirmResolver = resolve;
    });
  }

  elConfirmCancelBtn.addEventListener("click", () => resolveConfirm(false));
  elConfirmOkBtn.addEventListener("click", () => resolveConfirm(true));
  elConfirmModal.addEventListener("click", (e) => {
    if (e.target === elConfirmModal) resolveConfirm(false);
  });

  let toastTimer = null;
  function showToast(msg) {
    elToast.textContent = msg;
    elToast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      elToast.hidden = true;
    }, 2600);
  }

  async function copyText(text, label = "Copied") {
    try {
      await navigator.clipboard.writeText(text);
      showToast(label);
    } catch {
      showToast("Copy failed");
    }
  }

  function getOption(cmd, flag) {
    if (!cmd || !cmd.options) return null;
    return cmd.options.find((o) => o.flag === flag) || null;
  }

  function isUsable(cmd, flag) {
    const opt = getOption(cmd, flag);
    return Boolean(opt && (opt.status === "honored" || opt.status === "conditional"));
  }

  function splitExtraArgs(str) {
    if (!str || !str.trim()) return [];
    const tokens = [];
    let current = "";
    let quote = null;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (quote) {
        if (ch === quote) quote = null;
        else current += ch;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (/\s/.test(ch)) {
        if (current) {
          tokens.push(current);
          current = "";
        }
      } else {
        current += ch;
      }
    }
    if (current) tokens.push(current);
    return tokens;
  }

  function populateCommands(preferredCmdName = null) {
    const showAll = elShowAllCmds.checked;
    const cmds = state.commands.filter((c) => showAll || c.category === "text-to-image");
    const cached = cmds.filter((c) => c.has_cached_model);
    const other = cmds.filter((c) => !c.has_cached_model);

    elCmdSelect.innerHTML = "";

    const addGroup = (label, list) => {
      if (!list.length) return;
      const group = document.createElement("optgroup");
      group.label = label;
      for (const cmd of list) {
        const opt = document.createElement("option");
        opt.value = cmd.command;
        const shortName = cmd.command.replace(/^mflux-generate-?/, "") || "flux1 (classic)";
        const tag = cmd.has_cached_model ? "● " : "";
        opt.textContent = `${tag}${shortName}  (${cmd.command})`;
        group.appendChild(opt);
      }
      elCmdSelect.appendChild(group);
    };

    addGroup("Cached Locally", cached);
    addGroup(cached.length ? "Other Models (Auto-Download)" : "Discovered Models", other);

    const target =
      preferredCmdName && cmds.some((c) => c.command === preferredCmdName)
        ? preferredCmdName
        : cached[0]?.command || cmds[0]?.command;

    if (target) {
      elCmdSelect.value = target;
      onCommandChange();
    }
    updateRunAllCachedButton();
  }

  /**
   * Returns deduplicated locally cached text-to-image model targets.
   * When the same variant name appears in multiple CLIs (e.g. `z-image-turbo` in both
   * `mflux-generate-z-image` and `mflux-generate-z-image-turbo`), prefers the CLI whose
   * `default_model` matches that variant.
   */
  function getCachedModelTargets() {
    const byVariant = new Map();
    for (const cmd of state.commands) {
      if (cmd.category !== "text-to-image") continue;
      for (const v of cmd.model_variants || []) {
        if (!v.cached) continue;
        const candidate = {
          command: cmd.command,
          cmdSpec: cmd,
          model: v.name,
          quantize: (v.cached_quantizations && v.cached_quantizations[0]) || "none",
          isDefaultForCmd: cmd.default_model === v.name,
        };
        const existing = byVariant.get(v.name);
        if (!existing || (!existing.isDefaultForCmd && candidate.isDefaultForCmd)) {
          byVariant.set(v.name, candidate);
        }
      }
    }
    return [...byVariant.values()];
  }

  function normalizePromptForMatch(text) {
    return String(text || "")
      .trim()
      .replace(/\s+/g, " ")
      .toLowerCase();
  }

  /**
   * Maps model variant name -> matching GalleryItem (or active queued/running job)
   * that already ran the same prompt in the active project.
   */
  function getAlreadyRunModelsForPrompt(promptText) {
    const norm = normalizePromptForMatch(promptText);
    const map = new Map();
    if (!norm) return map;

    for (const item of state.gallery) {
      if (normalizePromptForMatch(item.prompt) !== norm) continue;
      const key = item.model || item.command;
      if (key && !map.has(key)) {
        map.set(key, {
          kind: "done",
          duration_secs: item.duration_secs,
        });
      }
    }

    for (const job of state.jobs.values()) {
      if ((job.project_id || "default") !== state.activeProjectId) continue;
      if (job.status !== "running" && job.status !== "queued") continue;
      if (normalizePromptForMatch(job.request?.prompt) !== norm) continue;
      const key = job.request?.model || job.request?.command;
      if (key && !map.has(key)) {
        map.set(key, {
          kind: job.status,
          duration_secs: null,
        });
      }
    }
    return map;
  }

  function updateRunAllCachedButton() {
    const targets = getCachedModelTargets();
    elRunAllCachedBtn.hidden = targets.length < 2;
    if (targets.length < 2) return;

    const prompt = elPromptInput.value.trim();
    const alreadyRun = getAlreadyRunModelsForPrompt(prompt);
    const doneCount = targets.filter((t) => alreadyRun.has(t.model)).length;
    const remaining = targets.length - doneCount;

    elRunAllCachedCount.className = "run-all-pill";
    if (doneCount === 0) {
      elRunAllCachedLabel.textContent = "Compare Across Models…";
      elRunAllCachedCount.textContent = `${targets.length} downloaded`;
    } else if (remaining > 0) {
      elRunAllCachedLabel.textContent = "Compare Remaining Models…";
      elRunAllCachedCount.textContent = `${remaining} left · ${doneCount} done`;
      elRunAllCachedCount.classList.add("has-remaining");
    } else {
      elRunAllCachedLabel.textContent = "Compare Across Models…";
      elRunAllCachedCount.textContent = `${doneCount}/${targets.length} done`;
      elRunAllCachedCount.classList.add("all-done");
    }
  }

  const STORAGE_KEY = "mflux-studio:composer:v1";
  const PROJECT_STORAGE_KEY = "mflux-studio:active-project";

  function getActiveProject() {
    return state.projects.find((p) => p.id === state.activeProjectId) || state.projects[0] || null;
  }

  function renderProjectSelector() {
    elProjectSelect.innerHTML = "";
    for (const p of state.projects) {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = `${p.name} (${p.image_count})`;
      elProjectSelect.appendChild(opt);
    }
    if (state.projects.some((p) => p.id === state.activeProjectId)) {
      elProjectSelect.value = state.activeProjectId;
    }
    const active = getActiveProject();
    elGalleryHeading.textContent = active ? `${active.name} Gallery` : "History Gallery";
    elClearProjectBtn.hidden = state.gallery.length === 0;
  }

  function renderProjectsModalList() {
    elProjectsList.innerHTML = "";
    for (const p of state.projects) {
      const row = document.createElement("div");
      row.className = "project-row" + (p.id === state.activeProjectId ? " active" : "");

      const isEditing = state.editingProjectId === p.id;

      if (isEditing) {
        const info = document.createElement("div");
        info.className = "project-row-info";
        const input = document.createElement("input");
        input.type = "text";
        input.className = "project-rename-input";
        input.maxLength = 64;
        input.value = p.name;
        input.setAttribute("aria-label", `Rename ${p.name}`);
        info.appendChild(input);

        const actions = document.createElement("div");
        actions.className = "project-row-actions";

        const saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "btn btn-primary btn-xs";
        saveBtn.textContent = "Save";

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "btn btn-ghost btn-xs";
        cancelBtn.textContent = "Cancel";

        const commitRename = async () => {
          const nextName = input.value.trim();
          if (!nextName) {
            showToast("Project name cannot be empty");
            input.focus();
            return;
          }
          if (nextName === p.name) {
            state.editingProjectId = null;
            renderProjectsModalList();
            return;
          }
          saveBtn.disabled = true;
          cancelBtn.disabled = true;
          const res = await fetch(`/api/projects/${encodeURIComponent(p.id)}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: nextName }),
          });
          if (res.ok) {
            state.editingProjectId = null;
            await refreshProjects();
            renderProjectsModalList();
            showToast("Project renamed");
          } else {
            const err = await res.json().catch(() => ({}));
            showToast(err.error || "Rename failed");
            saveBtn.disabled = false;
            cancelBtn.disabled = false;
            input.focus();
          }
        };

        const cancelRename = () => {
          state.editingProjectId = null;
          renderProjectsModalList();
        };

        saveBtn.addEventListener("click", commitRename);
        cancelBtn.addEventListener("click", cancelRename);
        input.addEventListener("keydown", (e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            commitRename();
          } else if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            cancelRename();
          }
        });

        actions.appendChild(saveBtn);
        actions.appendChild(cancelBtn);
        row.appendChild(info);
        row.appendChild(actions);
        elProjectsList.appendChild(row);
        requestAnimationFrame(() => {
          input.focus();
          input.select();
        });
        continue;
      }

      const info = document.createElement("div");
      info.className = "project-row-info";
      info.innerHTML = `
        <div class="project-row-name">${escapeHtml(p.name)}${p.is_default ? ' <span class="muted">(default)</span>' : ""}</div>
        <div class="project-row-meta">${p.image_count} image${p.image_count === 1 ? "" : "s"} · ${escapeHtml(p.id)}</div>
      `;
      info.addEventListener("click", async () => {
        state.editingProjectId = null;
        await switchProject(p.id);
        elProjectsModal.hidden = true;
      });

      const actions = document.createElement("div");
      actions.className = "project-row-actions";

      if (p.id !== state.activeProjectId) {
        const openBtn = document.createElement("button");
        openBtn.type = "button";
        openBtn.className = "btn btn-ghost btn-xs";
        openBtn.textContent = "Open";
        openBtn.addEventListener("click", async () => {
          state.editingProjectId = null;
          await switchProject(p.id);
          elProjectsModal.hidden = true;
        });
        actions.appendChild(openBtn);
      }

      if (!p.is_default) {
        const renameBtn = document.createElement("button");
        renameBtn.type = "button";
        renameBtn.className = "btn btn-ghost btn-xs";
        renameBtn.textContent = "Rename";
        renameBtn.addEventListener("click", () => {
          state.editingProjectId = p.id;
          renderProjectsModalList();
        });
        actions.appendChild(renameBtn);
      }

      if (p.image_count > 0) {
        const clearBtn = document.createElement("button");
        clearBtn.type = "button";
        clearBtn.className = "btn btn-ghost btn-xs";
        clearBtn.textContent = "Clear";
        clearBtn.addEventListener("click", () => handleClearProject(p.id, p.name));
        actions.appendChild(clearBtn);
      }

      if (!p.is_default) {
        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "btn btn-danger btn-xs";
        delBtn.textContent = "Delete";
        delBtn.addEventListener("click", async () => {
          const confirmed = await showConfirm({
            title: "Delete Project",
            message: `Delete project "${p.name}" and all ${p.image_count} image(s) inside it? This cannot be undone.`,
            confirmText: "Delete Project",
          });
          if (!confirmed) return;
          const res = await fetch(`/api/projects/${encodeURIComponent(p.id)}`, { method: "DELETE" });
          if (res.ok) {
            state.editingProjectId = null;
            if (state.activeProjectId === p.id) {
              state.activeProjectId = "default";
            }
            await refreshProjects();
            await loadProjectGallery(state.activeProjectId);
            renderProjectsModalList();
            showToast(`Deleted "${p.name}"`);
          } else {
            const err = await res.json().catch(() => ({}));
            showToast(err.error || "Delete failed");
          }
        });
        actions.appendChild(delBtn);
      }

      row.appendChild(info);
      row.appendChild(actions);
      elProjectsList.appendChild(row);
    }
  }

  async function refreshProjects() {
    const res = await fetch("/api/projects");
    if (!res.ok) return;
    state.projects = await res.json();
    if (!state.projects.some((p) => p.id === state.activeProjectId)) {
      state.activeProjectId = "default";
    }
    renderProjectSelector();
  }

  function setStageLoadingOverlay(visible, { stageText = "", pctText = "", elapsedText = null } = {}) {
    elPreviewCanvas.classList.toggle("is-generating", visible);
    elStageLoadingOverlay.hidden = !visible;
    if (!visible) return;
    if (stageText) elStageLoadingStage.textContent = stageText;
    if (pctText) {
      elStageLoadingPct.textContent = pctText;
      elStageLoadingPct.hidden = false;
    } else {
      elStageLoadingPct.hidden = true;
    }
    if (elapsedText != null) {
      elStageLoadingElapsed.textContent = elapsedText;
      elStageLoadingElapsed.hidden = !elapsedText;
    }
  }

  function resetStageToEmpty() {
    state.currentStageItem = null;
    setStageLoadingOverlay(false);
    elStageImage.hidden = true;
    elStageImage.removeAttribute("src");
    elEmptyStage.hidden = false;
    elStageFooter.hidden = true;
    elStageBadge.className = "badge";
    elStageBadge.textContent = "Ready";
    const active = getActiveProject();
    elStageSubtitle.textContent = active
      ? `Workspace "${active.name}" is empty — pick a model and prompt to generate`
      : "Pick a model and prompt to start generating";
    elStageTimer.hidden = true;
    elCancelJobBtn.hidden = true;
    elProgressWrap.hidden = true;
    syncStagedCardHighlight();
  }

  async function loadProjectGallery(projectId) {
    const res = await fetch(`/api/gallery?project=${encodeURIComponent(projectId)}`);
    if (!res.ok) return;
    state.gallery = await res.json();
    renderGallery();
    renderProjectSelector();

    // Show active running job if it belongs to this project; otherwise latest image or empty canvas
    const runningInProject = [...state.jobs.values()].find(
      (j) =>
        (j.status === "running" || j.status === "queued") &&
        (j.project_id || "default") === projectId
    );
    if (runningInProject) {
      if (state.gallery.length > 0 && state.currentStageItem?.project_id !== projectId) {
        showStageImage(state.gallery[0]);
      }
      renderActiveJob(runningInProject);
    } else if (state.gallery.length > 0) {
      setStageLoadingOverlay(false);
      elProgressWrap.hidden = true;
      elCancelJobBtn.hidden = true;
      stopTimer(state.gallery[0].duration_secs);
      showStageImage(state.gallery[0]);
      elStageBadge.className = "badge";
      elStageBadge.textContent = "Latest";
      elStageSubtitle.textContent = `${state.gallery[0].model || state.gallery[0].command} — ${state.gallery[0].prompt}`;
    } else {
      resetStageToEmpty();
    }
  }

  async function switchProject(projectId) {
    state.activeProjectId = projectId;
    try {
      localStorage.setItem(PROJECT_STORAGE_KEY, projectId);
    } catch {
      // ignore
    }
    renderProjectSelector();
    await loadProjectGallery(projectId);
  }

  async function handleClearProject(projectId, projectName) {
    const confirmed = await showConfirm({
      title: "Clear Project",
      message: `Delete ALL images in "${projectName}"? This cannot be undone.`,
      confirmText: "Clear Images",
    });
    if (!confirmed) return;
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}/images`, {
      method: "DELETE",
    });
    if (res.ok) {
      const data = await res.json();
      await refreshProjects();
      if (state.activeProjectId === projectId) {
        await loadProjectGallery(projectId);
      }
      if (!elProjectsModal.hidden) {
        renderProjectsModalList();
      }
      showToast(`Cleared ${data.cleared} image(s) from "${projectName}"`);
    } else {
      showToast("Failed to clear project");
    }
  }

  function saveComposerPrefs() {
    try {
      const prefs = {
        command: elCmdSelect.value,
        variant: elVariantSelect.value,
        customModel: elCustomModelInput.value,
        width: elWidthInput.value,
        height: elHeightInput.value,
        steps: elStepsInput.value,
        quantize: elQuantizeSelect.value,
        guidance: elGuidanceInput.value,
        count: elCountInput.value,
        lowRam: elLowRamCheck.checked,
        vaeTiling: elVaeTilingCheck.checked,
        smallTe: elSmallTeCheck.checked,
        ssdStream: elSsdStreamCheck.checked,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
      // ignore storage quota / private mode
    }
  }

  function loadComposerPrefs() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function refreshQuantizeOptions(preferredQuant = null) {
    const cmd = state.selectedCommand;
    if (!cmd) return;
    const quantOpt = getOption(cmd, "--quantize");
    elQuantizeField.hidden = !isUsable(cmd, "--quantize");
    if (elQuantizeField.hidden) return;

    const selectedVar = (cmd.model_variants || []).find((v) => v.name === elVariantSelect.value);
    const cachedQuants = new Set(selectedVar?.cached_quantizations || []);
    const choices = quantOpt?.choices || ["4", "6", "8", "bf16", "none"];

    elQuantizeSelect.innerHTML = `<option value="auto">Auto (RAM)</option>`;
    for (const c of choices) {
      const opt = document.createElement("option");
      opt.value = c;
      const shortLabel = /^\d+$/.test(c) ? `${c}-bit` : c;
      const baseLabel = /^\d+$/.test(c) ? `${c}-bit (-q ${c})` : c === "none" ? "none (upstream)" : c;
      opt.textContent = cachedQuants.has(c) ? `● ${shortLabel} · cached` : baseLabel;
      elQuantizeSelect.appendChild(opt);
    }

    if (preferredQuant && [...elQuantizeSelect.options].some((o) => o.value === preferredQuant)) {
      elQuantizeSelect.value = preferredQuant;
    } else if (cachedQuants.size > 0) {
      // Prefer a locally cached quantization level automatically to avoid unexpected downloads
      const bestCached = selectedVar.cached_quantizations[0];
      if ([...elQuantizeSelect.options].some((o) => o.value === bestCached)) {
        elQuantizeSelect.value = bestCached;
      }
    } else {
      elQuantizeSelect.value = "auto";
    }
  }

  function onCommandChange(preferredVariant = null, preferredQuant = null) {
    const cmd = state.commands.find((c) => c.command === elCmdSelect.value);
    state.selectedCommand = cmd || null;
    if (!cmd) return;

    elCmdDesc.textContent = cmd.description || "";

    // Populate model variants
    const variants = cmd.model_variants || [];
    elVariantSelect.innerHTML = "";

    if (variants.length > 0) {
      for (const v of variants) {
        const opt = document.createElement("option");
        opt.value = v.name;
        const qInfo = v.cached_quantizations?.length
          ? ` (cached: ${v.cached_quantizations.join(", ")})`
          : "";
        opt.textContent = v.cached ? `● ${v.name}${qInfo}` : v.name;
        elVariantSelect.appendChild(opt);
      }
    } else {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "Default model";
      elVariantSelect.appendChild(opt);
    }

    if (isUsable(cmd, "--model")) {
      const customOpt = document.createElement("option");
      customOpt.value = "__custom__";
      customOpt.textContent = "Custom HuggingFace repo / local path...";
      elVariantSelect.appendChild(customOpt);
      elVariantField.hidden = false;
    } else {
      elVariantField.hidden = true;
    }

    if (preferredVariant) {
      const match = variants.some((v) => v.name === preferredVariant);
      if (match) {
        elVariantSelect.value = preferredVariant;
        elCustomModelField.hidden = true;
      } else if (preferredVariant === "__custom__") {
        elVariantSelect.value = "__custom__";
        elCustomModelField.hidden = false;
      } else {
        elVariantSelect.value = "__custom__";
        elCustomModelField.hidden = false;
        elCustomModelInput.value = preferredVariant;
      }
    } else {
      const defaultVar =
        variants.find((v) => v.cached)?.name || cmd.default_model || variants[0]?.name || "";
      elVariantSelect.value = defaultVar;
      elCustomModelField.hidden = elVariantSelect.value !== "__custom__";
    }

    // Negative prompt & batch count
    elNegPromptField.hidden = !isUsable(cmd, "--negative-prompt");
    elCountField.hidden = !isUsable(cmd, "--seed");

    // Guidance
    const guidanceOpt = getOption(cmd, "--guidance");
    const guidanceUsable = Boolean(
      guidanceOpt && (guidanceOpt.status === "honored" || guidanceOpt.status === "conditional")
    );
    elGuidanceField.hidden = !guidanceUsable;
    if (guidanceOpt && guidanceOpt.status === "conditional" && guidanceOpt.condition) {
      elGuidanceLabel.textContent = "Guidance (conditional)";
      elGuidanceLabel.title = guidanceOpt.condition;
    } else {
      elGuidanceLabel.textContent = "Guidance";
      elGuidanceLabel.title = "";
    }

    refreshQuantizeOptions(preferredQuant);

    // Advanced options visibility
    $("opt-low-ram").hidden = !isUsable(cmd, "--low-ram");
    $("opt-vae-tiling").hidden = !isUsable(cmd, "--vae-tiling");
    $("opt-small-te").hidden = !isUsable(cmd, "--small-text-encoder");
    $("opt-ssd-stream").hidden = !isUsable(cmd, "--ssd-stream");
    $("opt-scheduler").hidden = !isUsable(cmd, "--scheduler");
    $("opt-precision").hidden = !isUsable(cmd, "--compute-precision");
    $("opt-cache-limit").hidden = !isUsable(cmd, "--mlx-cache-limit-gb");
    $("opt-step-cache").hidden = !isUsable(cmd, "--step-cache-ratio");
    $("opt-base-model").hidden = !isUsable(cmd, "--base-model");

    updateCliPreview();
  }

  function buildRequestPayload() {
    const cmd = state.selectedCommand;
    let model = null;
    if (elVariantSelect.value === "__custom__") {
      model = elCustomModelInput.value.trim() || null;
    } else if (elVariantSelect.value) {
      model = elVariantSelect.value;
    }

    const intOrNull = (val) => {
      const n = parseInt(val, 10);
      return Number.isFinite(n) ? n : null;
    };
    const floatOrNull = (val) => {
      const n = parseFloat(val);
      return Number.isFinite(n) ? n : null;
    };

    return {
      command: cmd ? cmd.command : elCmdSelect.value,
      prompt: elPromptInput.value.trim(),
      project_id: state.activeProjectId || "default",
      negative_prompt: !elNegPromptField.hidden ? elNegPromptInput.value.trim() || null : null,
      model,
      base_model: elBaseModelInput.value.trim() || null,
      width: intOrNull(elWidthInput.value),
      height: intOrNull(elHeightInput.value),
      steps: intOrNull(elStepsInput.value),
      guidance: !elGuidanceField.hidden ? floatOrNull(elGuidanceInput.value) : null,
      seed: intOrNull(elSeedInput.value),
      count: Math.max(1, Math.min(8, intOrNull(elCountInput.value) || 1)),
      quantize: elQuantizeSelect.value !== "auto" ? elQuantizeSelect.value : null,
      scheduler: elSchedulerInput.value.trim() || null,
      compute_precision: elPrecisionSelect.value || null,
      low_ram: elLowRamCheck.checked,
      vae_tiling: elVaeTilingCheck.checked,
      small_text_encoder: elSmallTeCheck.checked,
      ssd_stream: elSsdStreamCheck.checked,
      mlx_cache_limit_gb: floatOrNull(elCacheLimitInput.value),
      step_cache_ratio: floatOrNull(elStepCacheInput.value),
      extra_args: splitExtraArgs(elExtraArgsInput.value),
    };
  }

  function shellQuote(arg) {
    if (/^[a-zA-Z0-9._/:-=]+$/.test(arg)) return arg;
    return `'${arg.replace(/'/g, "'\\''")}'`;
  }

  function updateCliPreview() {
    const cmd = state.selectedCommand;
    if (!cmd) return;
    const req = buildRequestPayload();
    const parts = [cmd.command];

    if (req.model && isUsable(cmd, "--model")) parts.push("--model", shellQuote(req.model));
    if (req.base_model && isUsable(cmd, "--base-model"))
      parts.push("--base-model", shellQuote(req.base_model));
    parts.push("--prompt", shellQuote(req.prompt || "<your prompt>"));
    if (req.negative_prompt && isUsable(cmd, "--negative-prompt"))
      parts.push("--negative-prompt", shellQuote(req.negative_prompt));
    if (req.width && isUsable(cmd, "--width")) parts.push("--width", String(req.width));
    if (req.height && isUsable(cmd, "--height")) parts.push("--height", String(req.height));
    if (req.steps && isUsable(cmd, "--steps")) parts.push("--steps", String(req.steps));
    if (req.guidance != null && isUsable(cmd, "--guidance"))
      parts.push("--guidance", String(req.guidance));
    if (req.seed != null && isUsable(cmd, "--seed")) {
      const seeds = Array.from({ length: req.count }, (_, i) => String(req.seed + i));
      parts.push("--seed", ...seeds);
    } else if (req.count > 1 && isUsable(cmd, "--seed")) {
      parts.push("--auto-seeds", String(req.count));
    }
    if (req.quantize && isUsable(cmd, "--quantize")) parts.push("-q", req.quantize);
    if (req.low_ram && isUsable(cmd, "--low-ram")) parts.push("--low-ram");
    if (req.vae_tiling && isUsable(cmd, "--vae-tiling")) parts.push("--vae-tiling");
    if (req.small_text_encoder && isUsable(cmd, "--small-text-encoder"))
      parts.push("--small-text-encoder");
    if (req.ssd_stream && isUsable(cmd, "--ssd-stream")) parts.push("--ssd-stream");
    if (req.scheduler && isUsable(cmd, "--scheduler"))
      parts.push("--scheduler", shellQuote(req.scheduler));
    if (req.compute_precision && isUsable(cmd, "--compute-precision"))
      parts.push("--compute-precision", req.compute_precision);
    if (req.mlx_cache_limit_gb && isUsable(cmd, "--mlx-cache-limit-gb"))
      parts.push("--mlx-cache-limit-gb", String(req.mlx_cache_limit_gb));
    if (req.step_cache_ratio && isUsable(cmd, "--step-cache-ratio"))
      parts.push("--step-cache-ratio", String(req.step_cache_ratio));
    for (const a of req.extra_args) parts.push(shellQuote(a));

    elCliPreview.textContent = parts.join(" ");
    elAspectLabel.textContent = `${req.width || "auto"} × ${req.height || "auto"}`;
  }

  function updateQueuePill() {
    let running = 0;
    let queued = 0;
    for (const j of state.jobs.values()) {
      if (j.status === "running") running++;
      else if (j.status === "queued") queued++;
    }
    const total = running + queued;
    if (total === 0) {
      elQueuePill.hidden = true;
      elCancelAllBtn.hidden = true;
    } else {
      elQueuePill.hidden = false;
      elQueuePillText.textContent =
        queued > 0 ? `${running} running · ${queued} queued` : `1 generating`;
      elCancelAllBtn.hidden = total <= 1;
    }
  }

  function startTimer(startedIso) {
    stopTimer();
    state.activeStartedAt = startedIso ? new Date(startedIso).getTime() : Date.now();
    elStageTimer.hidden = false;
    const tick = () => {
      const secs = Math.max(0, (Date.now() - state.activeStartedAt) / 1000);
      const formatted = `${secs.toFixed(1)}s`;
      elStageTimer.textContent = formatted;
      if (!elStageLoadingOverlay.hidden) {
        elStageLoadingElapsed.textContent = formatted;
        elStageLoadingElapsed.hidden = false;
      }
    };
    tick();
    state.timerHandle = setInterval(tick, 100);
  }

  function stopTimer(finalSecs = null) {
    if (state.timerHandle) {
      clearInterval(state.timerHandle);
      state.timerHandle = null;
    }
    if (finalSecs != null) {
      elStageTimer.hidden = false;
      elStageTimer.textContent = `${finalSecs.toFixed(1)}s`;
    }
  }

  function renderActiveJob(job) {
    if (!job) return;
    state.activeJobId = job.id;

    elStageSubtitle.textContent = `${job.request.model || job.request.command} — ${job.request.prompt}`;

    // Logs
    elLogsOutput.textContent = (job.logs || []).join("\n");
    elLogsCount.textContent = `${(job.logs || []).length} lines`;
    elLogsOutput.scrollTop = elLogsOutput.scrollHeight;

    // Status badge & progress
    elStageBadge.className = "badge";
    if (job.status === "queued") {
      elStageBadge.textContent = "Queued";
      elProgressWrap.hidden = false;
      elProgressFill.classList.add("indeterminate");
      elProgressFill.style.width = "";
      elProgressStage.textContent = "Waiting in queue...";
      elProgressPct.textContent = "";
      elCancelJobBtn.hidden = false;
      stopTimer();
      elStageTimer.hidden = true;
      setStageLoadingOverlay(true, {
        stageText: "Waiting in queue...",
        pctText: "",
        elapsedText: "",
      });
    } else if (job.status === "running") {
      elStageBadge.textContent = "Generating";
      elStageBadge.classList.add("badge-running");
      elProgressWrap.hidden = false;
      elCancelJobBtn.hidden = false;
      const stageText = job.stage || "Running...";
      elProgressStage.textContent = stageText;
      let pctText = "";
      if (job.progress_pct != null) {
        elProgressFill.classList.remove("indeterminate");
        elProgressFill.style.width = `${job.progress_pct}%`;
        pctText =
          job.step != null && job.total_steps != null
            ? `${job.step}/${job.total_steps} (${Math.round(job.progress_pct)}%)`
            : `${Math.round(job.progress_pct)}%`;
        elProgressPct.textContent = pctText;
      } else {
        elProgressFill.classList.add("indeterminate");
        elProgressFill.style.width = "";
        elProgressPct.textContent = "";
      }
      setStageLoadingOverlay(true, {
        stageText,
        pctText,
        elapsedText: elStageTimer.hidden ? "0.0s" : elStageTimer.textContent,
      });
      if (!state.timerHandle) startTimer(job.started_at);
    } else if (job.status === "completed") {
      setStageLoadingOverlay(false);
      elStageBadge.textContent = "Done";
      elStageBadge.classList.add("badge-success");
      elProgressWrap.hidden = true;
      elCancelJobBtn.hidden = true;
      stopTimer(job.duration_secs);
      if (job.image_url) {
        showStageImage({
          id: job.id,
          filename: job.output_filename,
          image_url: job.image_url,
          project_id: job.project_id || state.activeProjectId,
          command: job.request.command,
          model: job.request.model,
          prompt: job.request.prompt,
          negative_prompt: job.request.negative_prompt,
          width: job.request.width,
          height: job.request.height,
          steps: job.request.steps,
          guidance: job.request.guidance,
          seed: job.request.seed,
          quantize: job.request.quantize,
          duration_secs: job.duration_secs,
          cli_command: job.cli_command,
          request: job.request,
        });
      }
    } else if (job.status === "failed") {
      setStageLoadingOverlay(false);
      elStageBadge.textContent = "Failed";
      elStageBadge.classList.add("badge-error");
      elProgressWrap.hidden = true;
      elCancelJobBtn.hidden = true;
      stopTimer(job.duration_secs);
      elStageSubtitle.textContent = job.error || "Generation failed";
      elLogsDrawer.open = true;
    } else if (job.status === "cancelled") {
      setStageLoadingOverlay(false);
      elStageBadge.textContent = "Cancelled";
      elStageBadge.classList.add("badge-muted");
      elProgressWrap.hidden = true;
      elCancelJobBtn.hidden = true;
      stopTimer(job.duration_secs);
    }
  }

  function showStageImage(item) {
    state.currentStageItem = item;
    elEmptyStage.hidden = true;
    elStageImage.src = item.image_url;
    elStageImage.hidden = false;
    elStageFooter.hidden = false;

    const pills = [];
    if (item.model || item.command) pills.push(item.model || item.command);
    if (item.width && item.height) pills.push(`${item.width}×${item.height}`);
    if (item.steps) pills.push(`${item.steps} steps`);
    if (item.quantize) pills.push(`q${item.quantize}`);
    if (item.seed != null) pills.push(`seed ${item.seed}`);
    if (item.duration_secs != null) pills.push(`${item.duration_secs.toFixed(1)}s`);

    elStageMetaPills.innerHTML = pills
      .map((p) => `<span class="meta-pill">${escapeHtml(p)}</span>`)
      .join("");
    elStageDownloadBtn.href = item.image_url;
    elStageDownloadBtn.download = item.filename || "mflux-image.png";
    syncStagedCardHighlight();
  }

  function syncStagedCardHighlight() {
    const stagedId = state.currentStageItem?.id || null;
    for (const card of elGalleryGrid.querySelectorAll(".gallery-card")) {
      card.classList.toggle("is-staged", Boolean(stagedId && card.dataset.id === stagedId));
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function getFilteredGallery() {
    const query = elGallerySearch.value.trim().toLowerCase();
    return state.gallery.filter((item) => {
      if (!query) return true;
      const hay = `${item.prompt} ${item.model || ""} ${item.command} ${item.seed ?? ""}`.toLowerCase();
      return hay.includes(query);
    });
  }

  function createGalleryCard(item) {
    const card = document.createElement("article");
    card.className = "gallery-card";
    if (state.currentStageItem?.id === item.id) {
      card.classList.add("is-staged");
    }
    card.dataset.id = item.id;
    const modelLabel = item.model || item.command.replace(/^mflux-generate-?/, "");
    const dur = item.duration_secs != null ? `${item.duration_secs.toFixed(1)}s` : "";
    const thumbSrc = item.thumb_url || item.image_url;
    card.innerHTML = `
      <div class="gallery-thumb">
        <img src="${escapeHtml(thumbSrc)}" alt="${escapeHtml(item.prompt)}" loading="lazy" decoding="async" />
        <div class="gallery-card-actions">
          <button type="button" class="gallery-action-pill" data-action="remix" title="Load settings into composer">Remix</button>
          <button type="button" class="gallery-action-pill" data-action="stage" title="Display on main stage">Stage</button>
        </div>
      </div>
      <div class="gallery-card-info">
        <div class="gallery-card-prompt">${escapeHtml(item.prompt)}</div>
        <div class="gallery-card-meta">
          <span>${escapeHtml(modelLabel)}</span>
          <span>${escapeHtml(dur)}</span>
        </div>
      </div>
    `;
    const img = card.querySelector(".gallery-thumb img");
    if (img.complete) {
      img.classList.add("is-loaded");
    } else {
      img.addEventListener("load", () => img.classList.add("is-loaded"), { once: true });
      img.addEventListener("error", () => img.classList.add("is-loaded"), { once: true });
    }

    card.querySelector('[data-action="remix"]').addEventListener("click", (e) => {
      e.stopPropagation();
      applyRemix(item);
    });
    card.querySelector('[data-action="stage"]').addEventListener("click", (e) => {
      e.stopPropagation();
      showStageImage(item);
      if (!elPreviewCanvas.classList.contains("is-generating")) {
        elStageBadge.className = "badge";
        elStageBadge.textContent = "Preview";
        elStageSubtitle.textContent = `${item.model || item.command} — ${item.prompt}`;
        stopTimer(item.duration_secs);
      }
      showToast("Displayed on stage");
    });

    card.addEventListener("click", () => openModal(item));
    return card;
  }

  function renderGallery() {
    const query = elGallerySearch.value.trim();
    const filtered = getFilteredGallery();

    elGalleryCount.textContent = String(state.gallery.length);
    elClearProjectBtn.hidden = state.gallery.length === 0;
    updateRunAllCachedButton();
    const frag = document.createDocumentFragment();
    for (const item of filtered) {
      frag.appendChild(createGalleryCard(item));
    }
    elGalleryGrid.replaceChildren(frag);
    elEmptyGallery.hidden = filtered.length > 0;
    const active = getActiveProject();
    if (!filtered.length) {
      elEmptyGallery.textContent = query
        ? "No images match your filter in this project."
        : `No images in "${active ? active.name : "this project"}" yet. Generate one above!`;
    }
    if (!elModal.hidden && state.modalItem) {
      updateModalNav();
    }
  }

  function updateModalNav() {
    if (!state.modalItem) {
      elModalPrevBtn.hidden = true;
      elModalNextBtn.hidden = true;
      elModalNavCounter.hidden = true;
      return;
    }
    const list = getFilteredGallery();
    const idx = list.findIndex((g) => g.id === state.modalItem.id);
    if (idx === -1 || list.length <= 1) {
      elModalPrevBtn.hidden = true;
      elModalNextBtn.hidden = true;
      elModalNavCounter.hidden = true;
      return;
    }
    elModalPrevBtn.hidden = false;
    elModalNextBtn.hidden = false;
    elModalNavCounter.hidden = false;
    elModalPrevBtn.disabled = idx <= 0;
    elModalNextBtn.disabled = idx >= list.length - 1;
    elModalNavCounter.textContent = `${idx + 1} / ${list.length}`;
  }

  function navigateModal(delta) {
    if (!state.modalItem) return;
    const list = getFilteredGallery();
    const idx = list.findIndex((g) => g.id === state.modalItem.id);
    if (idx === -1) return;
    const nextIdx = idx + delta;
    if (nextIdx >= 0 && nextIdx < list.length) {
      openModal(list[nextIdx]);
    }
  }

  function openModal(item) {
    state.modalItem = item;
    elModalImage.src = item.image_url;
    elModalPrompt.textContent = item.prompt || "";

    if (item.negative_prompt) {
      elModalNegWrap.hidden = false;
      elModalNegPrompt.textContent = item.negative_prompt;
    } else {
      elModalNegWrap.hidden = true;
    }

    const rows = [
      ["Command", item.command],
      ["Model", item.model || "default"],
      ["Size", item.width && item.height ? `${item.width} × ${item.height}` : "auto"],
      ["Steps", item.steps != null ? String(item.steps) : "auto"],
      ["Guidance", item.guidance != null ? String(item.guidance) : "auto"],
      ["Quantize", item.quantize || "auto"],
      ["Seed", item.seed != null ? String(item.seed) : "—"],
      ["Duration", item.duration_secs != null ? `${item.duration_secs.toFixed(2)}s` : "—"],
      ["Created", item.created_at ? new Date(item.created_at).toLocaleString() : "—"],
    ];
    elModalMetaGrid.innerHTML = rows
      .map(([k, v]) => `<dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd>`)
      .join("");

    elModalCli.textContent = item.cli_command || "—";
    elModalDownloadBtn.href = item.image_url;
    elModalDownloadBtn.download = item.filename || "mflux-image.png";

    // Populate "Move to project" selector if there are multiple projects
    const otherProjects = state.projects.filter(
      (p) => p.id !== (item.project_id || state.activeProjectId)
    );
    if (otherProjects.length > 0) {
      elModalMoveSelect.innerHTML = "";
      for (const p of otherProjects) {
        const opt = document.createElement("option");
        opt.value = p.id;
        opt.textContent = `Move to: ${p.name}`;
        elModalMoveSelect.appendChild(opt);
      }
      elModalMoveRow.hidden = false;
    } else {
      elModalMoveRow.hidden = true;
    }

    elModal.hidden = false;
    updateModalNav();
  }

  function closeModal() {
    elModal.hidden = true;
    state.modalItem = null;
  }

  function applyRemix(item) {
    if (!item) return;
    const req = item.request || item;
    if (req.command) {
      if (
        !elShowAllCmds.checked &&
        state.commands.find((c) => c.command === req.command && c.category !== "text-to-image")
      ) {
        elShowAllCmds.checked = true;
      }
      populateCommands(req.command);
      onCommandChange(req.model || null, req.quantize || "auto");
    }
    if (req.prompt) elPromptInput.value = req.prompt;
    elNegPromptInput.value = req.negative_prompt || "";
    if (req.width) elWidthInput.value = req.width;
    if (req.height) elHeightInput.value = req.height;
    elStepsInput.value = req.steps != null ? req.steps : "";
    elGuidanceInput.value = req.guidance != null ? req.guidance : "";
    elSeedInput.value = req.seed != null ? req.seed : "";
    elCountInput.value = req.count || 1;
    elQuantizeSelect.value = req.quantize || "auto";
    elLowRamCheck.checked = Boolean(req.low_ram);
    elVaeTilingCheck.checked = Boolean(req.vae_tiling);
    elSmallTeCheck.checked = Boolean(req.small_text_encoder);
    elSsdStreamCheck.checked = Boolean(req.ssd_stream);
    elSchedulerInput.value = req.scheduler || "";
    elPrecisionSelect.value = req.compute_precision || "";
    elCacheLimitInput.value = req.mlx_cache_limit_gb != null ? req.mlx_cache_limit_gb : "";
    elStepCacheInput.value = req.step_cache_ratio != null ? req.step_cache_ratio : "";
    elBaseModelInput.value = req.base_model || "";
    elExtraArgsInput.value = Array.isArray(req.extra_args) ? req.extra_args.join(" ") : "";

    syncPresetChipHighlight();
    updateCliPreview();
    updateRunAllCachedButton();
    closeModal();
    showToast("Loaded settings into composer");
  }

  function syncPresetChipHighlight() {
    const w = parseInt(elWidthInput.value, 10);
    const h = parseInt(elHeightInput.value, 10);
    for (const chip of elSizePresets.querySelectorAll(".chip")) {
      const cw = parseInt(chip.dataset.w, 10);
      const ch = parseInt(chip.dataset.h, 10);
      chip.classList.toggle("active", cw === w && ch === h);
    }
  }

  // API & SSE
  async function loadInitialData() {
    const [healthRes, capsRes, projectsRes, jobsRes] = await Promise.all([
      fetch("/api/health"),
      fetch("/api/capabilities"),
      fetch("/api/projects"),
      fetch("/api/jobs"),
    ]);

    const health = await healthRes.json();
    const caps = await capsRes.json();
    const projects = await projectsRes.json();
    const jobs = await jobsRes.json();

    state.capabilities = caps;
    state.commands = caps.commands || [];
    state.projects = projects || [];
    elMfluxMeta.textContent = `mflux v${caps.mflux_version} · ${health.text_to_image_commands} text-to-image models`;

    try {
      const savedProj = localStorage.getItem(PROJECT_STORAGE_KEY);
      if (savedProj && state.projects.some((p) => p.id === savedProj)) {
        state.activeProjectId = savedProj;
      } else {
        state.activeProjectId = state.projects[0]?.id || "default";
      }
    } catch {
      state.activeProjectId = "default";
    }
    renderProjectSelector();

    populateCommands();

    // Restore saved composer preferences from localStorage
    const saved = loadComposerPrefs();
    if (saved) {
      if (saved.command && state.commands.some((c) => c.command === saved.command)) {
        populateCommands(saved.command);
        if (saved.customModel) elCustomModelInput.value = saved.customModel;
        onCommandChange(saved.variant || null, saved.quantize || null);
      }
      if (saved.width) elWidthInput.value = saved.width;
      if (saved.height) elHeightInput.value = saved.height;
      if (saved.steps != null) elStepsInput.value = saved.steps;
      if (saved.guidance != null) elGuidanceInput.value = saved.guidance;
      if (saved.count) elCountInput.value = saved.count;
      elLowRamCheck.checked = Boolean(saved.lowRam);
      elVaeTilingCheck.checked = Boolean(saved.vaeTiling);
      elSmallTeCheck.checked = Boolean(saved.smallTe);
      elSsdStreamCheck.checked = Boolean(saved.ssdStream);
      syncPresetChipHighlight();
      updateCliPreview();
    }

    state.jobs.clear();
    for (const j of jobs) state.jobs.set(j.id, j);
    updateQueuePill();

    await loadProjectGallery(state.activeProjectId);
  }

  const JOB_STATUS_RANK = {
    queued: 0,
    running: 1,
    completed: 2,
    failed: 2,
    cancelled: 2,
  };

  function mergeJobRecord(incoming) {
    const existing = state.jobs.get(incoming.id);
    if (!existing) {
      state.jobs.set(incoming.id, incoming);
      return { job: incoming, changed: true };
    }
    const prevRank = JOB_STATUS_RANK[existing.status] ?? 0;
    const nextRank = JOB_STATUS_RANK[incoming.status] ?? 0;
    if (nextRank < prevRank) {
      // Ignore stale snapshot (e.g. HTTP 202 "queued" arriving after SSE "running")
      return { job: existing, changed: false };
    }
    const merged = {
      ...existing,
      ...incoming,
      logs: incoming.logs && incoming.logs.length >= (existing.logs?.length || 0)
        ? incoming.logs
        : existing.logs || [],
    };
    state.jobs.set(incoming.id, merged);
    return { job: merged, changed: true };
  }

  function connectSSE() {
    let hasConnectedOnce = false;
    const es = new EventSource("/api/events");
    es.onopen = async () => {
      elSseStatus.className = "status-pill connected";
      elSseStatusText.textContent = "Connected";
      if (hasConnectedOnce) {
        try {
          const res = await fetch("/api/jobs");
          if (res.ok) {
            const jobs = await res.json();
            for (const j of jobs) mergeJobRecord(j);
            updateQueuePill();
            const active = jobs.find(
              (j) =>
                (j.project_id || "default") === state.activeProjectId &&
                (j.status === "running" || j.status === "queued")
            );
            if (active) renderActiveJob(active);
          }
        } catch {
          // ignore transient reconnect sync failure
        }
      }
      hasConnectedOnce = true;
    };
    es.onerror = () => {
      elSseStatus.className = "status-pill error";
      elSseStatusText.textContent = "Reconnecting...";
    };
    es.onmessage = (ev) => {
      if (!ev.data || ev.data === "keepalive") return;
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }

      if (msg.type === "job_updated") {
        const { job, changed } = mergeJobRecord(msg.job);
        if (!changed) return;
        updateQueuePill();
        updateRunAllCachedButton();
        if (
          (job.project_id || "default") === state.activeProjectId &&
          (!state.activeJobId || state.activeJobId === job.id || job.status === "running")
        ) {
          renderActiveJob(job);
        }
      } else if (msg.type === "job_log") {
        const job = state.jobs.get(msg.job_id);
        if (job) {
          job.logs = job.logs || [];
          if (msg.replace_last && job.logs.length > 0) {
            job.logs[job.logs.length - 1] = msg.line;
          } else if (job.logs[job.logs.length - 1] !== msg.line) {
            job.logs.push(msg.line);
            if (job.logs.length > 400) job.logs.shift();
          }
          if (state.activeJobId === msg.job_id) {
            if (!msg.replace_last && elLogsOutput.textContent && job.logs.length <= 400) {
              elLogsOutput.textContent += `\n${msg.line}`;
            } else {
              elLogsOutput.textContent = job.logs.join("\n");
            }
            elLogsCount.textContent = `${job.logs.length} lines`;
            elLogsOutput.scrollTop = elLogsOutput.scrollHeight;
          }
        }
      } else if (msg.type === "job_progress") {
        const job = state.jobs.get(msg.job_id);
        if (job) {
          const wasQueued = job.status === "queued";
          if (wasQueued) {
            job.status = "running";
            if (!job.started_at) job.started_at = new Date().toISOString();
            updateQueuePill();
          }
          job.step = msg.step;
          job.total_steps = msg.total_steps;
          job.progress_pct = msg.pct;
          job.stage = msg.stage;
          if (
            state.activeJobId === msg.job_id &&
            (job.project_id || "default") === state.activeProjectId
          ) {
            if (wasQueued) {
              elStageBadge.className = "badge badge-running";
              elStageBadge.textContent = "Generating";
              if (!state.timerHandle) startTimer(job.started_at);
            }
            const pctText = `${msg.step}/${msg.total_steps} (${Math.round(msg.pct)}%)`;
            elProgressFill.classList.remove("indeterminate");
            elProgressFill.style.width = `${msg.pct}%`;
            elProgressStage.textContent = msg.stage;
            elProgressPct.textContent = pctText;
            setStageLoadingOverlay(true, {
              stageText: msg.stage,
              pctText,
            });
          }
        }
      } else if (msg.type === "gallery_updated") {
        const item = msg.item;
        const itemProject = item.project_id || "default";
        const proj = state.projects.find((p) => p.id === itemProject);
        if (proj) {
          proj.image_count = (proj.image_count || 0) + 1;
          renderProjectSelector();
        }
        if (itemProject === state.activeProjectId) {
          state.gallery = [item, ...state.gallery.filter((g) => g.id !== item.id)];
          const query = elGallerySearch.value.trim();
          if (!query) {
            const existing = elGalleryGrid.querySelector(`[data-id="${CSS.escape(item.id)}"]`);
            if (existing) existing.remove();
            elGalleryGrid.prepend(createGalleryCard(item));
            elGalleryCount.textContent = String(state.gallery.length);
            elClearProjectBtn.hidden = false;
            elEmptyGallery.hidden = true;
            updateRunAllCachedButton();
          } else {
            renderGallery();
          }
        }
      }
    };
  }

  // Event listeners
  elShowAllCmds.addEventListener("change", () => populateCommands(elCmdSelect.value));
  elCmdSelect.addEventListener("change", () => {
    onCommandChange();
    saveComposerPrefs();
  });
  elVariantSelect.addEventListener("change", () => {
    elCustomModelField.hidden = elVariantSelect.value !== "__custom__";
    refreshQuantizeOptions();
    updateCliPreview();
    saveComposerPrefs();
  });

  elForm.addEventListener("input", () => {
    syncPresetChipHighlight();
    updateCliPreview();
    updateRunAllCachedButton();
  });
  elForm.addEventListener("change", () => {
    updateCliPreview();
    saveComposerPrefs();
  });

  elSizePresets.addEventListener("click", (e) => {
    const btn = e.target.closest(".chip");
    if (!btn) return;
    elWidthInput.value = btn.dataset.w;
    elHeightInput.value = btn.dataset.h;
    syncPresetChipHighlight();
    updateCliPreview();
  });

  elRandomSeedBtn.addEventListener("click", () => {
    elSeedInput.value = "";
    updateCliPreview();
    showToast("Seed set to random");
  });

  elCopyCliPreviewBtn.addEventListener("click", () => {
    copyText(elCliPreview.textContent, "CLI command copied");
  });

  elRefreshCapsBtn.addEventListener("click", async () => {
    elRefreshCapsBtn.disabled = true;
    elRefreshCapsBtn.textContent = "↻ Syncing...";
    try {
      const res = await fetch("/api/capabilities/refresh", { method: "POST" });
      if (!res.ok) throw new Error("refresh failed");
      const caps = await res.json();
      state.capabilities = caps;
      state.commands = caps.commands || [];
      const t2i = state.commands.filter((c) => c.category === "text-to-image").length;
      elMfluxMeta.textContent = `mflux v${caps.mflux_version} · ${t2i} text-to-image models`;
      populateCommands(elCmdSelect.value);
      showToast(`Discovered ${t2i} text-to-image models`);
    } catch (err) {
      showToast(`Refresh failed: ${err.message}`);
    } finally {
      elRefreshCapsBtn.disabled = false;
      elRefreshCapsBtn.textContent = "↻ Refresh";
    }
  });

  elForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = buildRequestPayload();
    if (!payload.prompt) {
      showToast("Enter a prompt first");
      elPromptInput.focus();
      return;
    }

    elGenerateBtn.disabled = true;
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Failed to start generation");
        return;
      }
      const { job, changed } = mergeJobRecord(data);
      updateQueuePill();
      if (changed) {
        renderActiveJob(job);
      }
      showToast(job.status === "queued" ? "Generation queued" : "Generation started");
    } catch (err) {
      showToast(`Request error: ${err.message}`);
    } finally {
      elGenerateBtn.disabled = false;
    }
  });

  // Cmd/Ctrl+Enter submits from anywhere in form
  elForm.addEventListener("keydown", (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      elForm.requestSubmit();
    }
  });

  elCancelJobBtn.addEventListener("click", async () => {
    if (!state.activeJobId) return;
    await fetch(`/api/jobs/${state.activeJobId}/cancel`, { method: "POST" });
    showToast("Cancelling job...");
  });

  elStageImage.addEventListener("click", () => {
    if (state.currentStageItem) openModal(state.currentStageItem);
  });
  elStageRemixBtn.addEventListener("click", () => applyRemix(state.currentStageItem));
  elStageCopyCliBtn.addEventListener("click", () => {
    if (state.currentStageItem?.cli_command) {
      copyText(state.currentStageItem.cli_command, "CLI command copied");
    }
  });

  elProjectSelect.addEventListener("change", () => {
    switchProject(elProjectSelect.value);
  });

  function openProjectsModal(focusInput = false) {
    state.editingProjectId = null;
    renderProjectsModalList();
    elProjectsModal.hidden = false;
    if (focusInput) {
      elNewProjectName.value = "";
      elNewProjectName.focus();
    }
  }

  elNewProjectBtn.addEventListener("click", () => openProjectsModal(true));
  elManageProjectsBtn.addEventListener("click", () => openProjectsModal(false));
  elProjectsCloseBtn.addEventListener("click", () => {
    state.editingProjectId = null;
    elProjectsModal.hidden = true;
  });
  elProjectsModal.addEventListener("click", (e) => {
    if (e.target === elProjectsModal) {
      state.editingProjectId = null;
      elProjectsModal.hidden = true;
    }
  });

  elCreateProjectForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = elNewProjectName.value.trim();
    if (!name) return;
    const res = await fetch("/api/projects", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    const data = await res.json();
    if (!res.ok) {
      showToast(data.error || "Failed to create project");
      return;
    }
    elNewProjectName.value = "";
    await refreshProjects();
    await switchProject(data.id);
    elProjectsModal.hidden = true;
    showToast(`Switched to new project "${data.name}"`);
  });

  elClearProjectBtn.addEventListener("click", () => {
    const active = getActiveProject();
    if (active) handleClearProject(active.id, active.name);
  });

  let searchDebounce = null;
  elGallerySearch.addEventListener("input", () => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(renderGallery, 120);
  });

  elModalClose.addEventListener("click", closeModal);
  elModalPrevBtn.addEventListener("click", () => navigateModal(-1));
  elModalNextBtn.addEventListener("click", () => navigateModal(1));
  elModal.addEventListener("click", (e) => {
    if (e.target === elModal) closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!elConfirmModal.hidden) {
        resolveConfirm(false);
        return;
      }
      if (!elModal.hidden) {
        closeModal();
        return;
      }
      if (!elProjectsModal.hidden) {
        state.editingProjectId = null;
        elProjectsModal.hidden = true;
        return;
      }
      if (!elCompareModal.hidden) {
        elCompareModal.hidden = true;
      }
      return;
    }

    if (!elModal.hidden && elConfirmModal.hidden) {
      const activeEl = document.activeElement;
      const inEditable =
        activeEl &&
        (activeEl.tagName === "INPUT" ||
          activeEl.tagName === "TEXTAREA" ||
          activeEl.tagName === "SELECT" ||
          activeEl.isContentEditable);
      if (inEditable) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        navigateModal(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        navigateModal(1);
      }
    }
  });

  elModalMoveBtn.addEventListener("click", async () => {
    if (!state.modalItem) return;
    const targetProject = elModalMoveSelect.value;
    if (!targetProject) return;
    const id = state.modalItem.id;
    const res = await fetch(`/api/gallery/${encodeURIComponent(id)}/move`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        from_project: state.modalItem.project_id || state.activeProjectId,
        target_project: targetProject,
      }),
    });
    if (res.ok) {
      state.gallery = state.gallery.filter((g) => g.id !== id);
      renderGallery();
      await refreshProjects();
      if (state.currentStageItem?.id === id) {
        if (state.gallery.length > 0) showStageImage(state.gallery[0]);
        else resetStageToEmpty();
      }
      closeModal();
      const targetName = state.projects.find((p) => p.id === targetProject)?.name || targetProject;
      showToast(`Moved image to "${targetName}"`);
    } else {
      const err = await res.json().catch(() => ({}));
      showToast(err.error || "Move failed");
    }
  });

  elModalRemixBtn.addEventListener("click", () => applyRemix(state.modalItem));
  elModalCopyCliBtn.addEventListener("click", () => {
    if (state.modalItem?.cli_command) {
      copyText(state.modalItem.cli_command, "CLI command copied");
    }
  });
  elModalDeleteBtn.addEventListener("click", async () => {
    if (!state.modalItem) return;
    const id = state.modalItem.id;
    const projId = state.modalItem.project_id || state.activeProjectId;
    const res = await fetch(
      `/api/gallery/${encodeURIComponent(id)}?project=${encodeURIComponent(projId)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      state.gallery = state.gallery.filter((g) => g.id !== id);
      renderGallery();
      await refreshProjects();
      if (state.currentStageItem?.id === id) {
        if (state.gallery.length > 0) showStageImage(state.gallery[0]);
        else resetStageToEmpty();
      }
      closeModal();
      showToast("Image deleted");
    } else {
      showToast("Failed to delete image");
    }
  });

  // Compare Across Downloaded Models modal & batch submission
  let compareTargets = [];

  function syncCompareSelectionUI() {
    const boxes = [...elCompareModelList.querySelectorAll('input[type="checkbox"]')];
    const checked = boxes.filter((b) => b.checked).length;
    elCompareSelectedCount.textContent = `${checked} of ${boxes.length} selected`;
    elCompareRunBtn.disabled = checked === 0;
    elCompareRunBtn.textContent =
      checked === 1 ? "Run on 1 Model" : `Run on ${checked} Models`;
  }

  function renderCompareModelRows() {
    const useNewProject = elCompareNewProject.checked;
    const doneCount = compareTargets.filter((t) => Boolean(t.alreadyRun)).length;
    const remainingCount = compareTargets.length - doneCount;
    const activeProjName = getActiveProject()?.name || "Default";

    if (!useNewProject && doneCount > 0) {
      elCompareSkipBanner.hidden = false;
      elCompareSkipText.textContent =
        remainingCount > 0
          ? `✓ ${doneCount} of ${compareTargets.length} models already ran this prompt in "${activeProjName}" — auto-skipped below (check any to re-run).`
          : `✓ All ${compareTargets.length} downloaded models already ran this prompt in "${activeProjName}". Check any to re-run, or create a new project below.`;
      elCompareSelectRemaining.hidden = remainingCount === 0;
      elCompareSelectRemaining.textContent = `Remaining (${remainingCount})`;
    } else {
      elCompareSkipBanner.hidden = true;
      elCompareSelectRemaining.hidden = true;
    }

    const frag = document.createDocumentFragment();
    compareTargets.forEach((t, idx) => {
      const isSkipped = !useNewProject && Boolean(t.alreadyRun);
      const checkedByDefault = useNewProject || !t.alreadyRun;
      const row = document.createElement("label");
      row.className = "compare-model-row" + (isSkipped ? " is-done" : "");

      let doneBadge = "";
      if (isSkipped) {
        if (t.alreadyRun.kind === "done") {
          const dur =
            t.alreadyRun.duration_secs != null
              ? ` · ${t.alreadyRun.duration_secs.toFixed(0)}s`
              : "";
          doneBadge = `<span class="compare-done-pill">✓ Done${dur}</span>`;
        } else {
          doneBadge = `<span class="compare-done-pill">⏳ ${escapeHtml(t.alreadyRun.kind)}</span>`;
        }
      }

      row.innerHTML = `
        <span class="compare-model-left">
          <input type="checkbox" data-idx="${idx}" ${checkedByDefault ? "checked" : ""} />
          <span>
            <div class="compare-model-name">${escapeHtml(t.model)}</div>
            <div class="compare-model-cmd">${escapeHtml(t.command)}</div>
          </span>
        </span>
        <span class="compare-badges">
          ${doneBadge}
          <span class="compare-quant-pill">● ${escapeHtml(t.quantize)}</span>
        </span>
      `;
      row.querySelector("input").addEventListener("change", syncCompareSelectionUI);
      frag.appendChild(row);
    });
    elCompareModelList.replaceChildren(frag);
    syncCompareSelectionUI();
  }

  function openCompareModal() {
    const prompt = elPromptInput.value.trim();
    if (!prompt) {
      showToast("Enter a prompt first");
      elPromptInput.focus();
      return;
    }

    const rawTargets = getCachedModelTargets();
    if (!rawTargets.length) {
      showToast("No locally downloaded models detected");
      return;
    }

    const alreadyRunMap = getAlreadyRunModelsForPrompt(prompt);
    compareTargets = rawTargets
      .map((t) => ({
        ...t,
        alreadyRun: alreadyRunMap.get(t.model) || null,
      }))
      // Sort unrun models to the top so remaining models are immediately visible
      .sort((a, b) => Number(Boolean(a.alreadyRun)) - Number(Boolean(b.alreadyRun)));

    const w = elWidthInput.value || "auto";
    const h = elHeightInput.value || "auto";
    elComparePromptPreview.textContent = `${prompt}\n\n(${w}×${h}${elCountInput.value > 1 ? ` · ×${elCountInput.value} seeds each` : ""})`;

    const suggestedSlug = prompt
      .replace(/[^a-zA-Z0-9\s]/g, "")
      .trim()
      .split(/\s+/)
      .slice(0, 4)
      .join(" ");
    elCompareProjectName.value = suggestedSlug ? `Compare: ${suggestedSlug}` : "Model Comparison";
    elCompareNewProject.checked = false;
    elCompareProjectNameField.hidden = true;

    renderCompareModelRows();
    elCompareModal.hidden = false;
  }

  elRunAllCachedBtn.addEventListener("click", openCompareModal);
  elCompareCloseBtn.addEventListener("click", () => {
    elCompareModal.hidden = true;
  });
  elCompareCancelBtn.addEventListener("click", () => {
    elCompareModal.hidden = true;
  });
  elCompareModal.addEventListener("click", (e) => {
    if (e.target === elCompareModal) elCompareModal.hidden = true;
  });

  elCompareSelectRemaining.addEventListener("click", () => {
    elCompareModelList.querySelectorAll('input[type="checkbox"]').forEach((b) => {
      const t = compareTargets[Number(b.dataset.idx)];
      b.checked = Boolean(t && !t.alreadyRun);
    });
    syncCompareSelectionUI();
  });
  $("compare-select-all").addEventListener("click", () => {
    elCompareModelList.querySelectorAll('input[type="checkbox"]').forEach((b) => {
      b.checked = true;
    });
    syncCompareSelectionUI();
  });
  $("compare-select-none").addEventListener("click", () => {
    elCompareModelList.querySelectorAll('input[type="checkbox"]').forEach((b) => {
      b.checked = false;
    });
    syncCompareSelectionUI();
  });
  $("compare-select-fast").addEventListener("click", () => {
    const fastPattern = /turbo|klein-4b|iris-3b$|schnell|boogu|lens/i;
    const useNewProject = elCompareNewProject.checked;
    elCompareModelList.querySelectorAll('input[type="checkbox"]').forEach((b) => {
      const t = compareTargets[Number(b.dataset.idx)];
      b.checked = Boolean(t && fastPattern.test(t.model) && (useNewProject || !t.alreadyRun));
    });
    syncCompareSelectionUI();
  });

  elCompareNewProject.addEventListener("change", () => {
    elCompareProjectNameField.hidden = !elCompareNewProject.checked;
    renderCompareModelRows();
    if (elCompareNewProject.checked) {
      elCompareProjectName.focus();
      elCompareProjectName.select();
    }
  });

  elCompareRunBtn.addEventListener("click", async () => {
    const selected = [...elCompareModelList.querySelectorAll('input[type="checkbox"]:checked')].map(
      (b) => compareTargets[Number(b.dataset.idx)]
    );
    if (!selected.length) return;

    elCompareRunBtn.disabled = true;
    elCompareRunBtn.textContent = "Queueing...";
    try {
      let targetProjectId = state.activeProjectId || "default";
      if (elCompareNewProject.checked) {
        const projName = elCompareProjectName.value.trim() || "Model Comparison";
        const pRes = await fetch("/api/projects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: projName }),
        });
        if (!pRes.ok) {
          const pErr = await pRes.json().catch(() => ({}));
          showToast(pErr.error || "Failed to create comparison project");
          return;
        }
        const newProj = await pRes.json();
        targetProjectId = newProj.id;
        await refreshProjects();
        await switchProject(newProj.id);
      }

      const base = buildRequestPayload();
      let sharedSeed = base.seed;
      if (elCompareSharedSeed.checked && sharedSeed == null) {
        sharedSeed = Math.floor(Math.random() * 2147483646);
      }

      const requests = selected.map((t) => ({
        ...base,
        command: t.command,
        model: t.model,
        quantize: t.quantize,
        project_id: targetProjectId,
        seed: elCompareSharedSeed.checked ? sharedSeed : null,
        negative_prompt: isUsable(t.cmdSpec, "--negative-prompt") ? base.negative_prompt : null,
        guidance: isUsable(t.cmdSpec, "--guidance") ? base.guidance : null,
        base_model: null,
      }));

      const res = await fetch("/api/generate/batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requests }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast(data.error || "Failed to queue batch");
        return;
      }

      for (const j of data.jobs || []) {
        mergeJobRecord(j);
      }
      updateQueuePill();
      const firstJob = (data.jobs || [])[0];
      if (firstJob) {
        renderActiveJob(state.jobs.get(firstJob.id) || firstJob);
      }
      elCompareModal.hidden = true;
      showToast(`Queued ${data.count} models${elCompareSharedSeed.checked ? ` (seed ${sharedSeed})` : ""}`);
    } catch (err) {
      showToast(`Batch request error: ${err.message}`);
    } finally {
      syncCompareSelectionUI();
    }
  });

  elCancelAllBtn.addEventListener("click", async () => {
    const confirmed = await showConfirm({
      title: "Cancel All Generations?",
      message: "This will stop the active generation and clear all remaining queued models.",
      confirmText: "Cancel All",
    });
    if (!confirmed) return;
    const res = await fetch("/api/jobs/cancel-all", { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      showToast(`Cancelled ${data.cancelled} job(s)`);
    } else {
      showToast("Failed to cancel jobs");
    }
  });

  // Electron Desktop integration (no-op in standard browser)
  function initDesktopControls() {
    const desktop = window.mfluxDesktop;
    if (!desktop) return;

    if (desktop.platform === "darwin") {
      document.body.classList.add("is-electron-mac");
    }

    const btnOutputs = $("desktop-outputs-btn");
    const btnSettings = $("desktop-settings-btn");
    const btnStop = $("desktop-stop-btn");
    const modal = $("settings-modal");
    const btnClose = $("settings-close-btn");
    const inpMfluxDir = $("cfg-mflux-dir");
    const inpOutputDir = $("cfg-output-dir");
    const inpPort = $("cfg-port");
    const chkKeepBg = $("cfg-keep-bg");
    const chkAutoStart = $("cfg-auto-start");
    const chkOpenLogin = $("cfg-open-login");

    btnOutputs.hidden = false;
    btnSettings.hidden = false;
    btnStop.hidden = false;

    async function openSettingsModal() {
      const cfg = await desktop.getSettings();
      inpMfluxDir.value = cfg.mfluxDir || "";
      inpOutputDir.value = cfg.outputDir || "";
      inpPort.value = cfg.port || 7860;
      chkKeepBg.checked = Boolean(cfg.keepInBackground);
      chkAutoStart.checked = Boolean(cfg.autoStart);
      chkOpenLogin.checked = Boolean(cfg.openAtLogin);
      modal.hidden = false;
    }

    function readSettingsForm() {
      return {
        mfluxDir: inpMfluxDir.value.trim(),
        outputDir: inpOutputDir.value.trim(),
        port: parseInt(inpPort.value, 10) || 7860,
        keepInBackground: chkKeepBg.checked,
        autoStart: chkAutoStart.checked,
        openAtLogin: chkOpenLogin.checked,
      };
    }

    btnOutputs.addEventListener("click", () => {
      const active = getActiveProject();
      desktop.openOutputsFolder(active?.path || null);
    });
    btnSettings.addEventListener("click", openSettingsModal);
    btnClose.addEventListener("click", () => {
      modal.hidden = true;
    });
    modal.addEventListener("click", (e) => {
      if (e.target === modal) modal.hidden = true;
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.hidden) modal.hidden = true;
    });

    btnStop.addEventListener("click", async () => {
      btnStop.disabled = true;
      btnStop.textContent = "Stopping...";
      await desktop.stopBackend();
    });

    $("cfg-pick-mflux").addEventListener("click", async () => {
      const picked = await desktop.pickDirectory("Select local mflux repository", inpMfluxDir.value);
      if (picked) inpMfluxDir.value = picked;
    });
    $("cfg-pick-output").addEventListener("click", async () => {
      const picked = await desktop.pickDirectory("Select outputs folder", inpOutputDir.value);
      if (picked) inpOutputDir.value = picked;
    });
    $("cfg-save-btn").addEventListener("click", async () => {
      await desktop.saveSettings(readSettingsForm());
      modal.hidden = true;
      showToast("Settings saved");
    });
    $("cfg-save-restart-btn").addEventListener("click", async () => {
      await desktop.saveSettings(readSettingsForm());
      modal.hidden = true;
      showToast("Restarting mflux backend...");
      await desktop.restartBackend();
    });
    $("cfg-open-browser-btn").addEventListener("click", () => desktop.openInBrowser());

    desktop.onOpenSettings(openSettingsModal);
  }

  initDesktopControls();

  // Boot
  loadInitialData()
    .then(connectSSE)
    .catch((err) => {
      elMfluxMeta.textContent = `Startup error: ${err.message}`;
      elSseStatus.className = "status-pill error";
      elSseStatusText.textContent = "Offline";
    });
})();
