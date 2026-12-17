(function () {
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  if (!reduce) {
    var reveals = document.querySelectorAll(".lp-reveal");
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (e) {
          if (e.isIntersecting) {
            e.target.classList.add("is-visible");
            io.unobserve(e.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
    );
    reveals.forEach(function (el) {
      io.observe(el);
    });
  } else {
    document.querySelectorAll(".lp-reveal").forEach(function (el) {
      el.classList.add("is-visible");
    });
  }

  var sectionOrder = ["vault", "graph", "mcp", "replay"];
  document.querySelectorAll(".lp-nav__links a").forEach(function (a) {
    a.addEventListener("click", function (e) {
      var id = a.getAttribute("href").slice(1);
      var idx = sectionOrder.indexOf(id);
      if (idx < 0) return;
      e.preventDefault();
      var dots = document.querySelectorAll(".sw-route__dot");
      if (dots[idx]) dots[idx].click();
    });
  });

  var dots = document.querySelectorAll(".sw-route__dot");
  var navLinks = document.querySelectorAll(".lp-nav__links a");
  if (dots.length && navLinks.length) {
    var obs = new IntersectionObserver(
      function () {
        /* route dots update via scroll-world internally */
      },
      { threshold: 0.5 }
    );
    window.addEventListener(
      "scroll",
      function () {
        var active = document.querySelector(".sw-route__dot.is-active");
        if (!active) return;
        var label = active.querySelector(".sw-route__label");
        if (!label) return;
        var text = label.textContent.trim().toLowerCase();
        navLinks.forEach(function (link) {
          var id = link.getAttribute("href").slice(1);
          link.classList.toggle(
            "is-active",
            text === id || (text === "start" && id === "replay")
          );
        });
      },
      { passive: true }
    );
  }
})();
