(() => {
  const pending = document.getElementById("pending");
  try {
    const count = Object.keys(sessionStorage).filter(
      (k) => k.startsWith("ledgerly:pos-sync:v1:") || k.startsWith("ledgerly:business-write:v1:"),
    ).length;
    if (count)
      pending.textContent =
        "This tab has pending records. Reconnect and sign in to the original account to review and sync them. Do not close this tab.";
  } catch {
    /* Storage may be unavailable. */
  }
  document.getElementById("retry").addEventListener("click", () => location.reload());
  window.addEventListener("online", () => {
    document.getElementById("retry").textContent = "Connection restored — reopen";
  });
})();
