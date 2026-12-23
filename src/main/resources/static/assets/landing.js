(() => {
  "use strict";

  const header = document.getElementById("siteHeader");
  const updateHeader = () => header?.classList.toggle("is-scrolled", window.scrollY > 18);
  updateHeader();
  window.addEventListener("scroll", updateHeader, { passive: true });

  const animated = document.querySelectorAll(".reveal");
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion || !("IntersectionObserver" in window)) {
    animated.forEach((node) => node.classList.add("is-visible"));
  } else {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -35px" });
    animated.forEach((node) => observer.observe(node));
  }

  const art = document.querySelector(".hero-art");
  if (art && !reduceMotion && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
    art.addEventListener("pointermove", (event) => {
      const rect = art.getBoundingClientRect();
      art.style.setProperty("--px", ((event.clientX - rect.left) / rect.width - 0.5) * 2);
      art.style.setProperty("--py", ((event.clientY - rect.top) / rect.height - 0.5) * 2);
    });
    art.addEventListener("pointerleave", () => {
      art.style.setProperty("--px", 0);
      art.style.setProperty("--py", 0);
    });
  }
})();
