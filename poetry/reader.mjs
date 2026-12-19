/** Preserve the original line and stanza boundaries on copy. */
export function poemText(title, stanzas) {
  return title + "\n\n" + stanzas.join("\n\n");
}

export async function writePoem(text, clipboard, fallback) {
  if (clipboard && typeof clipboard.writeText === "function") {
    try {
      await clipboard.writeText(text);
      return true;
    } catch {
      // Use the fallback when clipboard permission is unavailable.
    }
  }
  try {
    return Boolean(fallback(text));
  } catch {
    return false;
  }
}

function legacyCopy(text) {
  const previous = document.activeElement;
  const input = document.createElement("textarea");
  input.value = text;
  input.setAttribute("readonly", "");
  input.style.position = "fixed";
  input.style.insetInlineStart = "-9999px";
  document.body.append(input);
  try {
    input.focus();
    input.select();
    input.setSelectionRange(0, input.value.length);
    return document.execCommand("copy");
  } finally {
    input.remove();
    if (previous && typeof previous.focus === "function") {
      previous.focus({ preventScroll: true });
    }
  }
}

function prepareReader(reader) {
  const button = reader.querySelector("[data-copy-poem]");
  const status = reader.querySelector(".copy-status");
  const label = button.querySelector("span");
  const title = reader.querySelector("h2").textContent;
  const stanzas = [...reader.querySelectorAll(".poem-stanza")].map(
    stanza => stanza.textContent
  );
  const text = poemText(title, stanzas);
  let resetTimer;

  button.disabled = false;
  button.addEventListener("click", async () => {
    window.clearTimeout(resetTimer);
    button.disabled = true;
    const copied = await writePoem(text, navigator.clipboard, legacyCopy);
    button.disabled = false;
    label.textContent = copied ? "Copied" : "Copy";
    status.textContent = copied
      ? "Poem copied to clipboard."
      : "Copy unavailable. Select the poem text to copy manually.";
    if (copied) {
      resetTimer = window.setTimeout(() => {
        label.textContent = "Copy";
        status.textContent = "";
      }, 2500);
    }
  });
}

if (typeof document !== "undefined") {
  document.querySelectorAll(".poem-reader").forEach(prepareReader);
}
