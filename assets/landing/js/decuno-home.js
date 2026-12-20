/* DECUNO HOME â€” mobile navigation */
document.addEventListener("DOMContentLoaded", function () {
  const body = document.body;
  const menuToggle = document.querySelector(".decuno-home-menu-toggle");
  const sidebar = document.querySelector(".decuno-home-sidebar");
  const overlay = document.querySelector(".decuno-home-sidebar-overlay");
  const closeButton = document.querySelector(".decuno-home-sidebar-close");
  const sidebarLinks = document.querySelectorAll(".decuno-home-sidebar-link, .decuno-home-sidebar-play");

  if (!menuToggle || !sidebar || !overlay || !closeButton) return;

  function openMenu() {
    body.classList.add("decuno-home-menu-open");
    menuToggle.setAttribute("aria-expanded", "true");
    sidebar.setAttribute("aria-hidden", "false");
  }

  function closeMenu() {
    body.classList.remove("decuno-home-menu-open");
    menuToggle.setAttribute("aria-expanded", "false");
    sidebar.setAttribute("aria-hidden", "true");
  }

  menuToggle.addEventListener("click", openMenu);
  closeButton.addEventListener("click", closeMenu);
  overlay.addEventListener("click", closeMenu);

  sidebarLinks.forEach(function (link) {
    link.addEventListener("click", closeMenu);
  });

  document.addEventListener("keydown", function (event) {
    if (event.key === "Escape") closeMenu();
  });
});


document.addEventListener("DOMContentLoaded", function () {
  const track = document.querySelector(".decuno-home-comic__track");
  const content = document.querySelector(".decuno-home-comic__content");

  if (!track || !content) return;

  let resizeTimer;

  function setupMarquee() {
    // Remove previously generated duplicates
    track.querySelectorAll(".decuno-home-comic__content[data-clone]")
      .forEach(clone => clone.remove());

    const originalWidth = content.getBoundingClientRect().width;

    if (!originalWidth) return;

    // Add enough duplicates to cover the visible area
    const requiredCopies = Math.ceil(
      (window.innerWidth * 2) / originalWidth
    );

    for (let i = 0; i < requiredCopies; i++) {
      const clone = content.cloneNode(true);

      clone.dataset.clone = "true";
      clone.setAttribute("aria-hidden", "true");

      track.appendChild(clone);
    }

    // Animate exactly one original content width
    track.style.setProperty(
      "--decuno-marquee-width",
      `${originalWidth}px`
    );
  }

  setupMarquee();

  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(setupMarquee, 200);
  });
});

document.querySelectorAll('.decuno-home-faq__item').forEach(item => {
  const button = item.querySelector('.decuno-home-faq__question');
  const toggle = item.querySelector('.decuno-home-faq__toggle');

  button.addEventListener('click', () => {
    const isActive = item.classList.contains('is-active');

    document.querySelectorAll('.decuno-home-faq__item').forEach(faq => {
      faq.classList.remove('is-active');
      faq.querySelector('.decuno-home-faq__question')
        .setAttribute('aria-expanded', 'false');
      faq.querySelector('.decuno-home-faq__toggle').textContent = '+';
    });

    if (!isActive) {
      item.classList.add('is-active');
      button.setAttribute('aria-expanded', 'true');
      toggle.textContent = '−';
    }
  });
});
document.addEventListener("DOMContentLoaded", function () {
  const header = document.querySelector(".decuno-home-header");

  if (!header) return;

  function handleStickyHeader() {
    if (window.scrollY > 20) {
      header.classList.add("is-sticky");
    } else {
      header.classList.remove("is-sticky");
    }
  }

  window.addEventListener("scroll", handleStickyHeader, { passive: true });

  handleStickyHeader();
});
document.addEventListener("DOMContentLoaded", function () {
  const navLinks = document.querySelectorAll(".decuno-home-nav-link");

  const sections = document.querySelectorAll(
    "#home, #how-to-play, #about, #faq, #support"
  );

  function updateActiveLink() {
    let currentSection = "home";

    sections.forEach((section) => {
      const sectionTop = section.getBoundingClientRect().top;

      if (sectionTop <= 150) {
        currentSection = section.id;
      }
    });

    navLinks.forEach((link) => {
      link.classList.toggle(
        "is-active",
        link.getAttribute("href") === `#${currentSection}`
      );
    });
  }

  window.addEventListener("scroll", updateActiveLink, { passive: true });

  navLinks.forEach((link) => {
    link.addEventListener("click", function () {
      navLinks.forEach((item) => item.classList.remove("is-active"));
      this.classList.add("is-active");
    });
  });

  updateActiveLink();
});