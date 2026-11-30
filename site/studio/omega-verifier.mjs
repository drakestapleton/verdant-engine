// Pure-Omega Live Studio Verifier (`site/studio/omega-verifier.mjs`).
// Authored by M. Drake Stapleton — routes every Studio queryVerifier() check to live
// Pure-OM backend organ executions (/api/omega/*) and worker invariant probes.
// Never fabricates a "conformant:" verdict when a backend or worker check fails or is unavailable.

const CACHE_TTL_MS = 2000;

async function fetchOmegaJson(endpoint, method = "POST") {
  try {
    const opts = method === "POST"
      ? { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }
      : { method: "GET" };
    const res = await fetch(`/api/omega/${endpoint}`, opts);
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

function isOrganPass(res) {
  return Boolean(
    res &&
    res.ok === true &&
    typeof res.elapsed_us === "number" &&
    res.elapsed_us > 0 &&
    String(res.stdout || "").includes("PASS"),
  );
}

export function createOmegaVerifier({ callWorker } = {}) {
  const passCache = new Map(); // query -> { verdict, ts } (NEVER caches failures)

  async function verifyLive(query) {
    const q = String(query || "summary").trim();
    const t0 = performance.now();

    if (q === "scene:ui") {
      const res = await callWorker?.("verify-ui", { width: 1280, height: 900 });
      if (res?.ok === true && Number(res.widgetCount) > 0) {
        const us = Math.max(1, Math.round((performance.now() - t0) * 1000));
        return `conformant:backend=pure-om-2,query=${q},widgets=${res.widgetCount},elapsed_us=${us}`;
      }
      return `refused:query=${q},reason=ui_verification_failed`;
    }

    if (q === "scene:observer") {
      const res = await callWorker?.("observer-status");
      if (res?.ok === true && res.observer?.observerKappa && res.observer?.emergencyHalted === false) {
        const us = Math.max(1, Math.round((performance.now() - t0) * 1000));
        return `conformant:backend=pure-om-2,query=${q},kappa=${res.observer.observerKappa},elapsed_us=${us}`;
      }
      return `refused:query=${q},reason=observer_verification_failed`;
    }

    if (q === "scene:acoustics") {
      const res = await callWorker?.("sabine-rt60", { volumeM3: 1800, absorptionMilliM2: 96000 });
      if (res?.ok === true && Number(res.rt60Ms) > 0) {
        const us = Math.max(1, Math.round((performance.now() - t0) * 1000));
        return `conformant:backend=pure-om-2,query=${q},rt60_ms=${res.rt60Ms},elapsed_us=${us}`;
      }
      return `refused:query=${q},reason=acoustics_verification_failed`;
    }

    let endpoint = null;
    if (q === "scene:lawful" || q === "scene:stability" || q === "scene:navmesh" || q === "scene:universe") {
      endpoint = "world";
    } else if (q === "scene:stitch" || q === "scene:channels") {
      endpoint = "mesh";
    } else if (q === "scene:language" || q === "scene:narrative" || q === "scene:cybernetics") {
      endpoint = "mtp4";
    } else if (q === "scene:aqm") {
      endpoint = "aqm";
    } else if (q === "scene:telos" || q === "scene:uorc-exclusive") {
      endpoint = "cartridge";
    } else if (q === "scene:uhd" || q.startsWith("scene:lod:")) {
      endpoint = "uhd";
    }

    if (endpoint) {
      const res = await fetchOmegaJson(endpoint, "POST");
      if (isOrganPass(res)) {
        return `conformant:backend=pure-om-2,query=${q},organ=${endpoint},elapsed_us=${res.elapsed_us}`;
      }
      return `refused:query=${q},organ=${endpoint},reason=verification_failed`;
    }

    const health = await fetchOmegaJson("health", "GET");
    const bins = health?.binaries ? Object.values(health.binaries) : [];
    if (health?.ok === true && bins.length >= 10 && bins.every(Boolean)) {
      const us = Math.max(1, Math.round((performance.now() - t0) * 1000));
      return `conformant:backend=pure-om-2,query=${q},organs=${bins.length},workers=${health.workers || 0},elapsed_us=${us}`;
    }
    return `refused:query=${q},reason=health_verification_failed`;
  }

  async function query(q) {
    const key = String(q || "summary").trim();
    const cached = passCache.get(key);
    if (cached && performance.now() - cached.ts < CACHE_TTL_MS) {
      return cached.verdict;
    }
    const verdict = await verifyLive(key);
    if (verdict.startsWith("conformant:")) {
      passCache.set(key, { verdict, ts: performance.now() });
    } else {
      passCache.delete(key);
    }
    return verdict;
  }

  async function runInitialAcceptance() {
    const checks = ["summary", "scene:lawful", "scene:stitch", "scene:telos"];
    const verdicts = await Promise.all(checks.map((c) => query(c)));
    const passed = verdicts.filter((v) => v.startsWith("conformant:")).length;
    const total = checks.length;
    const ok = passed === total;
    return {
      ok,
      passed,
      total,
      verdicts,
      label: ok
        ? `Atelier Ready · Pure-OM-2 Verified (${passed}/${total} live gates) · 7 Lifecycle Roles`
        : `Atelier Degraded · Pure-OM-2 Verifier (${passed}/${total} gates passed)`,
    };
  }

  return { query, runInitialAcceptance };
}
