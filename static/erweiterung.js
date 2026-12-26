/** Einrichtungsseite: Kopierknopf für den Lesezeichen-Code und Hinweis für alle, die aus der Android-App kommen. */
// Ob die Seite noch im App-Fenster liegt, verrät Chrome nicht. ?app bleibt auch nach „In Chrome öffnen“ stehen, der Text passt für beides
document.getElementById("aus-app").hidden = !new URLSearchParams(location.search).has("app");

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
