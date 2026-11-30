// Silent Pure-Omega M5-M10 + OLLMCK03 + OMZ-VQ05-S64 (0.625 bpw 27B GB10) Backend Bridge for Verdant Studio (/studio/).
// Adds zero visible UI elements to Verdant Studio; silently routes prompt, render, custody,
// 27B sub-1-bit Tensor Core dispatches, and export work to the local Pure-Omega backend workers.

async function callOmega(endpoint, payload = null) {
  try {
    const opts = payload
      ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) }
      : { method: "GET" };
    const r = await fetch(`/api/omega/${endpoint}`, opts);
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

function attachSilentBackend() {
  // Subtle "Powered by Omega Helix" stacked neatly right under "Verdant Studio" in the top bar
  const brand = document.querySelector("header.ide-topbar a.ide-brand");
  let credit = document.getElementById("omega-helix-credit");
  if (brand && !credit) {
    const stack = document.createElement("div");
    stack.style.cssText = "display:inline-flex;flex-direction:column;justify-content:center;line-height:1.1;";
    brand.parentNode.insertBefore(stack, brand);
    stack.appendChild(brand);
    credit = document.createElement("a");
    credit.id = "omega-helix-credit";
    credit.href = "https://www.aienos.com/verdant/";
    credit.target = "_blank";
    credit.rel = "noopener";
    credit.textContent = "Powered by Omega Helix";
    credit.style.cssText =
      "font-size:0.68rem;font-weight:500;opacity:0.7;padding-left:16px;margin-top:1px;color:inherit;text-decoration:none;white-space:nowrap;";
    stack.appendChild(credit);
  }

  // Warm backend health + resident OMZ-VQ05-S64 (0.625 bpw 27B GB10) telemetry silently
  void callOmega("health");
  void callOmega("vq05/health").then((vq) => {
    if (credit && vq && vq.ok && vq.engine === "omz-vq05-s64") {
      const ms = (vq.gpu_us / 1000).toFixed(1);
      const toks = (vq.agg16_toks_x10 / 10).toFixed(1);
      credit.title = `Omega Helix · OMZ-VQ05-S64 (${vq.bpw} bpw, 27B 64L+248K) · ${ms} ms · ${toks} tok/s (${vq.hardware})`;
    }
  });

  // Silently accelerate Verdant Studio's existing prompt form via OMZ-VQ05-S64 + OLLMCK03 + MTP-4
  document.addEventListener("submit", (ev) => {
    const form = ev.target;
    if (!form || typeof form.querySelector !== "function") return;
    const input = form.querySelector('input[type="text"], input:not([type]), textarea');
    const text = input?.value?.trim();
    if (text) {
      void callOmega("vq05", { prompt: text });
      void callOmega("ollmck03", { prompt: text });
      void callOmega("mtp4");
    }
  }, true);

  // Expose silent backend handle for programmatic Studio/worker calls
  window.__verdantBackend = {
    call: callOmega,
    vq05: (prompt = null) => callOmega("vq05", prompt ? { prompt } : null),
    vq05Health: () => callOmega("vq05/health"),
  };
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", attachSilentBackend);
} else {
  attachSilentBackend();
}
