(() => {
  const navigationType = globalThis.performance?.getEntriesByType?.("navigation")?.[0]?.type;
  if (!globalThis.chrome?.runtime?.sendMessage) return;
  if (location.hash) {
    const values = new URLSearchParams(location.hash.slice(1));
    if (values.get("claimProtocol") === "2" && values.get("extensionId") === chrome.runtime.id) {
      const handoffId = values.get("handoff");
      const launchId = values.get("launchId");
      document.addEventListener("DOMContentLoaded", async () => {
        const main = document.querySelector("#onboarding");
        if (!main || main.dataset.claimProtocol === "2") return;
        const result = await chrome.runtime.sendMessage({
          schema: "meccha-manual/cloud-claim-v2", type: "handoff.incompatible", handoffId, launchId
        }).catch(() => null);
        if (!result?.ok || !result.value?.blocked) return;
        const button = main.querySelector("#bootstrap");
        if (button) {
          button.disabled = true;
          button.textContent = "保存先の更新が必要です";
        }
        const status = main.querySelector("#status");
        if (status) status.textContent = "この画面は古いため、手順書の送信を止めました。編集画面に戻り、保存先の更新後にもう一度お試しください。";
      }, { once: true });
    }
    return;
  }
  if (navigationType && navigationType !== "navigate") return;
  void chrome.runtime.sendMessage({
    schema: "meccha-manual/cloud-claim-v2",
    type: "handoff.access-return"
  }).catch(() => undefined);
})();
