const form = document.querySelector("form");
const input = document.querySelector("#code");
const button = document.querySelector("button");
const message = document.querySelector("#message");

window.devicePairing.readClipboardCode().then((code) => {
  if (!input.value) input.value = code;
}).catch(() => {}); // The code field also accepts manual paste.

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (button.disabled) return;
  button.disabled = true;
  message.textContent = "Pairing…";
  try {
    const result = await window.devicePairing.submit(input.value);
    if (result.ok) {
      input.value = "";
      form.hidden = true;
      message.textContent = "Laptop paired. Check Linked devices in PeopleDesk. You can close this window.";
      return;
    }
    message.textContent = result.error;
  } catch {
    message.textContent = "Could not open the pairing service. Restart PeopleDesk Activity and try again.";
  } finally {
    button.disabled = false;
  }
});
