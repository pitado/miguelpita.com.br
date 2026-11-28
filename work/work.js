(() => {
  "use strict";

  // Filtro por stack: cada projeto lista as stacks em data-stack.
  const chips = Array.from(document.querySelectorAll("[data-filter]"));
  const projects = Array.from(document.querySelectorAll(".project[data-stack]"));
  const sections = Array.from(document.querySelectorAll(".section"));
  const emptyNote = document.getElementById("emptyNote");

  function apply(filter) {
    let visible = 0;

    for (const project of projects) {
      const stacks = project.dataset.stack.split(/\s+/);
      const show = filter === "all" || stacks.includes(filter);
      project.hidden = !show;
      if (show) visible += 1;
    }

    for (const section of sections) {
      const own = section.querySelectorAll(".project[data-stack]");
      if (!own.length) continue;
      const anyVisible = Array.from(own).some(project => !project.hidden);
      section.classList.toggle("is-empty", !anyVisible);
    }

    for (const chip of chips) {
      chip.setAttribute("aria-pressed", String(chip.dataset.filter === filter));
    }

    if (emptyNote) emptyNote.hidden = visible > 0;
  }

  for (const chip of chips) {
    chip.addEventListener("click", () => apply(chip.dataset.filter));
  }
})();
