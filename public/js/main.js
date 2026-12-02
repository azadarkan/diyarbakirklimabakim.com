/**
 * Klima Yaşar Usta — Front-end Etkileşimleri (Saf Vanilla JavaScript)
 * Backend ile JSON üzerinden (fetch API) iletişim kurmaya hazırdır.
 */

document.addEventListener("DOMContentLoaded", () => {
  initStickyNavbar();
  initBackToTop();
  initScrollReveal();
  initStatCounters();
  initServiceFiltersAndModal();
  initFaqSearchAndFilter();
  initContactForm();
});

/* ---------- 1. Sticky Navbar Gölgesi ---------- */
function initStickyNavbar() {
  const navbar = document.querySelector(".ky-navbar");
  if (!navbar) return;

  const onScroll = () => {
    navbar.classList.toggle("scrolled", window.scrollY > 24);
  };

  onScroll();
  window.addEventListener("scroll", onScroll, { passive: true });
}

/* ---------- 2. Yukarı Çık Butonu ---------- */
function initBackToTop() {
  const btn = document.getElementById("backToTopBtn");
  if (!btn) return;

  window.addEventListener(
    "scroll",
    () => {
      btn.classList.toggle("visible", window.scrollY > 360);
    },
    { passive: true }
  );

  btn.addEventListener("click", () => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
}

/* ---------- 3. Scroll Reveal Animasyonları ---------- */
function initScrollReveal() {
  const elements = document.querySelectorAll(".reveal");
  if (!elements.length) return;

  if (!("IntersectionObserver" in window)) {
    elements.forEach((el) => el.classList.add("is-visible"));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12 }
  );

  elements.forEach((el) => observer.observe(el));
}

/* ---------- 4. İstatistik Sayaç Animasyonu ---------- */
function initStatCounters() {
  const counters = document.querySelectorAll("[data-counter]");
  if (!counters.length) return;

  const animateCounter = (el) => {
    const target = Number(el.dataset.counter || 0);
    const suffix = el.dataset.suffix || "";
    const duration = 1200;
    const startTime = performance.now();

    const step = (now) => {
      const progress = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.floor(eased * target);
      el.textContent = current.toLocaleString("tr-TR") + suffix;
      if (progress < 1) {
        requestAnimationFrame(step);
      } else {
        el.textContent = target.toLocaleString("tr-TR") + suffix;
      }
    };

    requestAnimationFrame(step);
  };

  if (!("IntersectionObserver" in window)) {
    counters.forEach(animateCounter);
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          animateCounter(entry.target);
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.35 }
  );

  counters.forEach((el) => observer.observe(el));
}

/* ---------- 5. Hizmetler Kategori Filtresi & Detay Modalı ---------- */
function initServiceFiltersAndModal() {
  const filterButtons = document.querySelectorAll("[data-service-filter]");
  const serviceCards = document.querySelectorAll("[data-service-category]");

  if (filterButtons.length && serviceCards.length) {
    filterButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const selected = btn.dataset.serviceFilter;

        filterButtons.forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");

        serviceCards.forEach((card) => {
          const matches = selected === "all" || card.dataset.serviceCategory === selected;
          card.classList.toggle("d-none", !matches);
        });
      });
    });
  }

  // Hizmet Detay Modalı (JSON data-service attribute üzerinden doldurulur)
  const detailModalEl = document.getElementById("serviceDetailModal");
  if (!detailModalEl) return;

  detailModalEl.addEventListener("show.bs.modal", (event) => {
    const trigger = event.relatedTarget;
    if (!trigger) return;

    const raw = trigger.getAttribute("data-service");
    if (!raw) return;

    try {
      const service = JSON.parse(raw);
      detailModalEl.querySelector("#modalServiceBadge").textContent = service.categoryLabel || "";
      detailModalEl.querySelector("#modalServiceTitle").textContent = service.title || "";
      detailModalEl.querySelector("#modalServiceDesc").textContent = service.fullDescription || "";
      detailModalEl.querySelector("#modalServiceDuration").textContent = service.duration || "-";
      detailModalEl.querySelector("#modalServiceWarranty").textContent = service.warranty || "-";
      detailModalEl.querySelector("#modalServicePrice").textContent = service.priceInfo || "-";

      const listEl = detailModalEl.querySelector("#modalServiceFeatures");
      listEl.innerHTML = "";
      (service.features || []).forEach((feat) => {
        const li = document.createElement("li");
        li.innerHTML = '<i class="bi bi-check-circle-fill"></i><span></span>';
        li.querySelector("span").textContent = feat;
        listEl.appendChild(li);
      });

      const ctaLink = detailModalEl.querySelector("#modalServiceCta");
      if (ctaLink) {
        ctaLink.href = `/iletisim?hizmet=${encodeURIComponent(service.title)}`;
      }
    } catch (err) {
      console.error("Hizmet verisi çözümlenemedi:", err);
    }
  });
}

/* ---------- 6. S.S.S. Canlı Arama & Kategori Filtresi ---------- */
function initFaqSearchAndFilter() {
  const searchInput = document.getElementById("faqSearchInput");
  const filterButtons = document.querySelectorAll("[data-faq-filter]");
  const faqItems = document.querySelectorAll("[data-faq-item]");
  const emptyState = document.getElementById("faqEmptyState");
  const countBadge = document.getElementById("faqResultCount");

  if (!faqItems.length) return;

  let activeCategory = "all";

  const applyFilter = () => {
    const query = (searchInput ? searchInput.value : "").trim().toLocaleLowerCase("tr-TR");
    let visibleCount = 0;

    faqItems.forEach((item) => {
      const cat = item.dataset.faqCategory || "";
      const text = item.textContent.toLocaleLowerCase("tr-TR");
      const matchesCat = activeCategory === "all" || cat === activeCategory;
      const matchesQuery = !query || text.includes(query);

      const show = matchesCat && matchesQuery;
      item.classList.toggle("d-none", !show);
      if (show) visibleCount++;
    });

    if (emptyState) {
      emptyState.classList.toggle("d-none", visibleCount > 0);
    }
    if (countBadge) {
      countBadge.textContent = `${visibleCount} soru gösteriliyor`;
    }
  };

  if (searchInput) {
    searchInput.addEventListener("input", applyFilter);
  }

  filterButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      activeCategory = btn.dataset.faqFilter;
      filterButtons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      applyFilter();
    });
  });

  const resetBtn = document.getElementById("faqResetBtn");
  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      activeCategory = "all";
      if (searchInput) searchInput.value = "";
      filterButtons.forEach((b) => {
        b.classList.toggle("active", b.dataset.faqFilter === "all");
      });
      applyFilter();
    });
  }
}

/* ---------- 7. İletişim & Servis Talep Formu (JSON POST -> /api/contact) ---------- */
function initContactForm() {
  const form = document.getElementById("contactRequestForm");
  if (!form) return;

  // URL parametresinden gelen hizmet seçimini otomatik işaretle (?hizmet=...)
  const params = new URLSearchParams(window.location.search);
  const preselectedService = params.get("hizmet");
  const serviceSelect = form.querySelector("#serviceType");
  if (preselectedService && serviceSelect) {
    const matchingOption = Array.from(serviceSelect.options).find(
      (opt) => opt.value.toLowerCase() === preselectedService.toLowerCase()
    );
    if (matchingOption) {
      serviceSelect.value = matchingOption.value;
    }
  }

  const alertBox = document.getElementById("contactFormAlert");
  const submitBtn = document.getElementById("contactSubmitBtn");

  const showAlert = (type, message) => {
    if (!alertBox) return;
    alertBox.className = `alert alert-${type} d-flex align-items-center gap-2 rounded-3 mb-4`;
    const icon = type === "success" ? "bi-check-circle-fill" : "bi-exclamation-triangle-fill";
    alertBox.innerHTML = `<i class="bi ${icon} fs-5"></i><div></div>`;
    alertBox.querySelector("div").textContent = message;
    alertBox.classList.remove("d-none");
    alertBox.scrollIntoView({ behavior: "smooth", block: "nearest" });
  };

  form.addEventListener("submit", async (e) => {
    e.preventDefault();

    if (!form.checkValidity()) {
      form.classList.add("was-validated");
      showAlert("warning", "Lütfen zorunlu alanları eksiksiz doldurun.");
      return;
    }

    const payload = {
      fullName: form.fullName.value.trim(),
      phone: form.phone.value.trim(),
      email: form.email.value.trim(),
      district: form.district.value.trim(),
      serviceType: form.serviceType.value,
      brandModel: form.brandModel.value.trim(),
      preferredDate: form.preferredDate.value,
      message: form.message.value.trim(),
      website: form.website ? form.website.value : ""
    };

    const originalHtml = submitBtn.innerHTML;
    submitBtn.disabled = true;
    submitBtn.innerHTML =
      '<span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>Gönderiliyor...';

    try {
      const endpoint = form.getAttribute("action") || "/api/contact";
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify(payload)
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Talebiniz gönderilirken bir hata oluştu.");
      }

      showAlert(
        "success",
        result.message || "Servis talebiniz başarıyla alındı. En kısa sürede size dönüş yapacağız."
      );
      form.reset();
      form.classList.remove("was-validated");
    } catch (error) {
      showAlert("danger", error.message || "Sunucuya bağlanılamadı. Lütfen tekrar deneyin.");
    } finally {
      submitBtn.disabled = false;
      submitBtn.innerHTML = originalHtml;
    }
  });
}
