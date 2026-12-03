function showStartupError(error: unknown) {
  console.error(error);
  const button = document.querySelector<HTMLButtonElement>("#start");
  if (!button) return;
  button.textContent = "Для запуска нужен WebGL 2";
  button.disabled = true;
}

function showModuleError(event: ErrorEvent) {
  event.preventDefault();
  showStartupError(event.error);
}

window.addEventListener("error", showModuleError, { once: true });

function runStartup(initializeGame: () => Promise<void>) {
  window.removeEventListener("error", showModuleError);
  try {
    void initializeGame().catch(showStartupError);
  } catch (error) {
    showStartupError(error);
  }
}

export { runStartup };
