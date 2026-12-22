/** Kopierknopf für den Lesezeichen-Code. */
const code = document.getElementById("code");
const status = document.getElementById("code-status");

document.getElementById("btn-code").onclick = async () => {
  try {
    await navigator.clipboard.writeText(code.value);
    status.textContent = "Code ist kopiert.";
  } catch {
    code.select();
    status.textContent = "Bitte den markierten Code selbst kopieren.";
  }
};
