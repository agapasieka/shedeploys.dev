// Contact form: Web3Forms delivery. The access key is public by design —
// the destination inbox is bound to it on Web3Forms' side, never written here.
export const ACCESS_KEY = "e06de062-0ad1-4b12-830e-c7fbf73cb200";
const ENDPOINT = "https://api.web3forms.com/submit";

const SUBJECT = "shedeploys.dev contact";
const LISTING_SUBJECT = "shedeploys.dev contact — re: cyberattack listing";
const REF_RE = /^[A-Za-z0-9_-]{1,200}$/;

/** ?ref=<listing id> arrives from a cyberattack detail page. @returns {{ref: string}} */
export function readPrefill(search) {
  const ref = new URLSearchParams(search).get("ref") || "";
  return { ref: REF_RE.test(ref) ? ref : "" };
}

/** @returns {FormData} */
export function buildSubmission(fields, accessKey) {
  const ref = fields.ref && REF_RE.test(fields.ref) ? fields.ref : "";
  const fd = new FormData();
  fd.set("access_key", accessKey);
  fd.set("subject", ref ? LISTING_SUBJECT : SUBJECT);
  fd.set("from_name", fields.name);
  fd.set("replyto", fields.email);
  fd.set("email", fields.email);
  fd.set("message", fields.message);
  if (ref) fd.set("ref", ref);
  return fd;
}

function init() {
  const form = document.getElementById("contactForm");
  if (!form) return;
  const status = document.getElementById("formStatus");
  const button = form.querySelector('button[type="submit"]');
  const f = form.elements; // not form.name: that is the <form>'s own name attribute
  const prefill = readPrefill(location.search);
  f.ref.value = prefill.ref;

  const show = (msg, ok) => {
    status.textContent = msg;
    status.dataset.state = ok ? "ok" : "error";
  };
  const SUCCESS = "Thanks — your message is on its way. I'll reply by email.";
  const FAILURE = "Couldn't send right now. Please try again in a minute.";

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (f.botcheck.checked) { show(SUCCESS, true); form.reset(); return; }
    button.disabled = true;
    status.textContent = "Sending…";
    delete status.dataset.state;
    try {
      const body = buildSubmission({
        name: f.name.value.trim(),
        email: f.email.value.trim(),
        message: f.message.value.trim(),
        ref: f.ref.value,
      }, ACCESS_KEY);
      const res = await fetch(ENDPOINT, { method: "POST", body, headers: { Accept: "application/json" } });
      const json = await res.json().catch(() => ({}));
      if (json.success === true) { show(SUCCESS, true); form.reset(); }
      else show(FAILURE, false);
    } catch {
      show(FAILURE, false);
    } finally {
      button.disabled = false;
    }
  });
}

if (typeof document !== "undefined") init();
