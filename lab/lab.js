(() => {
  "use strict";

  // Atalho para abrir uma nota: normaliza o nome do mesmo jeito que o
  // worker aceita (a-z, 0-9, _ e -, até 48 caracteres).
  const jump = document.getElementById("notesJump");
  if (jump) {
    jump.addEventListener("submit", event => {
      event.preventDefault();
      const input = jump.elements.slug;
      const slug = input.value
        .toLowerCase()
        .normalize("NFD")
        .replace(/[̀-ͯ]/g, "")
        .replace(/[^a-z0-9_-]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 48);
      window.location.href = slug ? `/notes/${slug}` : "/notes";
    });
  }

  // Mostra os traços da peça deste aparelho, lidos do mesmo perfil
  // que a home usa para montar o shader.
  const art = window.MPAdaptiveArt;
  const traits = document.getElementById("dnaTraits");

  function fill() {
    if (!art?.getProfile || !traits) return;
    try {
      const geometry = art.getProfile().geometry || {};
      const values = {
        family: geometry.family,
        species: geometry.baseSpecies || geometry.species,
        energy: geometry.archetypes?.energy,
        order: geometry.archetypes?.order,
        density: geometry.archetypes?.density,
        surface: geometry.surface,
        styleName: geometry.styleName
      };
      for (const [key, value] of Object.entries(values)) {
        const node = traits.querySelector(`[data-trait="${key}"]`);
        if (node) node.textContent = value || "—";
      }
      const grammar = traits.querySelector("[data-grammar]");
      if (grammar && geometry.grammar) grammar.textContent = geometry.grammar;
    }
    catch (error) {
      console.warn("Perfil da arte indisponível:", error);
    }
  }

  fill();

  const reroll = document.getElementById("dnaReroll");
  if (reroll) {
    if (!art?.resetIdentity) {
      reroll.hidden = true;
    }
    else {
      // Troca a semente deste aparelho; a home passa a mostrar a nova peça.
      reroll.addEventListener("click", () => {
        art.resetIdentity();
        window.location.reload();
      });
    }
  }
})();
