// Projects dropdown in the nav (same behaviour as the inline script on index.html).
const b = document.getElementById("projBtn"), m = document.getElementById("projMenu");
if (b && m) {
  const close = () => { m.classList.remove("open"); b.setAttribute("aria-expanded", "false"); };
  b.addEventListener("click", (e) => { e.stopPropagation(); b.setAttribute("aria-expanded", m.classList.toggle("open")); });
  m.addEventListener("click", (e) => e.stopPropagation());
  document.addEventListener("click", close);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && m.classList.contains("open")) { close(); b.focus(); } });
}
