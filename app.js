(() => {
  "use strict";

  const API_URL =
    "https://restcountries.com/v3.1/all?fields=name,capital,region,subregion,population,flags,currencies,languages,timezones,cca3";
  const FETCH_TIMEOUT_MS = 9000;

  const NORTH_AMERICA_SUBREGIONS = new Set([
    "North America",
    "Northern America",
    "Central America",
    "Caribbean"
  ]);

  // App state
  const state = {
    countries: [],
    searchQuery: "",
    selectedRegion: "All",
    sortBy: "name-asc",
    usingFallback: false,
    lastFocusedCard: null
  };

  // DOM references
  const els = {
    statCount: document.getElementById("statCount"),
    statPopulation: document.getElementById("statPopulation"),
    searchInput: document.getElementById("searchInput"),
    clearSearchBtn: document.getElementById("clearSearchBtn"),
    regionSelect: document.getElementById("regionSelect"),
    sortSelect: document.getElementById("sortSelect"),
    resetBtn: document.getElementById("resetBtn"),
    emptyResetBtn: document.getElementById("emptyResetBtn"),
    regionChips: Array.from(document.querySelectorAll(".chip[data-region]")),
    statusBanner: document.getElementById("statusBanner"),
    statusBannerText: document.getElementById("statusBannerText"),
    retryBtn: document.getElementById("retryBtn"),
    resultsSummary: document.getElementById("resultsSummary"),
    dataSourceBadge: document.getElementById("dataSourceBadge"),
    dataSourceText: document.getElementById("dataSourceText"),
    loadingState: document.getElementById("loadingState"),
    countryGrid: document.getElementById("countryGrid"),
    emptyState: document.getElementById("emptyState"),
    emptyMessage: document.getElementById("emptyMessage"),
    // Modal
    detailModal: document.getElementById("detailModal"),
    closeModalBtn: document.getElementById("closeModalBtn"),
    modalFlag: document.getElementById("modalFlag"),
    modalRegionBadge: document.getElementById("modalRegionBadge"),
    modalCodeBadge: document.getElementById("modalCodeBadge"),
    modalCountryName: document.getElementById("modalCountryName"),
    modalOfficialName: document.getElementById("modalOfficialName"),
    modalCapital: document.getElementById("modalCapital"),
    modalPopulation: document.getElementById("modalPopulation"),
    modalRegion: document.getElementById("modalRegion"),
    modalSubregion: document.getElementById("modalSubregion"),
    modalCurrency: document.getElementById("modalCurrency"),
    modalLanguages: document.getElementById("modalLanguages"),
    modalTimezones: document.getElementById("modalTimezones")
  };

  const numberFormatter = new Intl.NumberFormat("en-US");
  const compactFormatter = new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1
  });

  /* ---------- Helpers ---------- */

  // Map REST Countries API region/subregion to the 6 filter regions
  function getDisplayRegion(country) {
    if (country.region === "Americas") {
      if (country.subregion === "South America") return "South America";
      if (NORTH_AMERICA_SUBREGIONS.has(country.subregion)) return "North America";
      return "North America";
    }
    return country.region || "Other";
  }

  function getCountryName(country) {
    return country?.name?.common || country?.name?.official || "Unknown";
  }

  function getCapitalText(country) {
    if (Array.isArray(country.capital) && country.capital.length > 0) {
      return country.capital.join(", ");
    }
    return "N/A";
  }

  function getCurrenciesText(country) {
    if (!country.currencies || typeof country.currencies !== "object") return "N/A";
    const entries = Object.entries(country.currencies);
    if (entries.length === 0) return "N/A";
    return entries
      .map(([code, info]) => {
        const name = info?.name || code;
        const symbol = info?.symbol ? ` (${info.symbol})` : "";
        return `${name}${symbol} · ${code}`;
      })
      .join(" | ");
  }

  function getLanguagesList(country) {
    if (!country.languages || typeof country.languages !== "object") return ["N/A"];
    const values = Object.values(country.languages).filter(Boolean);
    return values.length > 0 ? values : ["N/A"];
  }

  function getTimezonesList(country) {
    if (!Array.isArray(country.timezones) || country.timezones.length === 0) return ["N/A"];
    return country.timezones;
  }

  function createFallbackFlagDataUri(code, name) {
    const label = (code || name || "??").slice(0, 3).toUpperCase();
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">
        <defs>
          <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#0f172a"/>
            <stop offset="100%" stop-color="#394d75"/>
          </linearGradient>
        </defs>
        <rect width="320" height="200" fill="url(#g)"/>
        <circle cx="160" cy="100" r="56" fill="rgba(196,181,253,0.18)" stroke="#c4b5fd" stroke-width="2"/>
        <text x="160" y="112" text-anchor="middle" fill="#ede9fe" font-family="Inter, Arial, sans-serif" font-size="34" font-weight="700">${label}</text>
      </svg>
    `.trim();
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  }

  function getFlagSrc(country) {
    return (
      country?.flags?.svg ||
      country?.flags?.png ||
      createFallbackFlagDataUri(country.cca3, getCountryName(country))
    );
  }

  function attachFlagFallback(imgEl, country) {
    imgEl.onerror = () => {
      imgEl.onerror = null;
      imgEl.src = createFallbackFlagDataUri(country.cca3, getCountryName(country));
    };
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /* ---------- Loading & Rendering ---------- */

  function renderSkeletons(count = 8) {
    const html = Array.from({ length: count })
      .map(
        () => `
        <div class="skeleton-card" aria-hidden="true">
          <div class="skeleton-flag skeleton-shimmer"></div>
          <div class="skeleton-body">
            <div class="skeleton-line skeleton-line--title skeleton-shimmer"></div>
            <div class="skeleton-line skeleton-line--med skeleton-shimmer"></div>
            <div class="skeleton-line skeleton-line--short skeleton-shimmer"></div>
            <div class="skeleton-line skeleton-line--med skeleton-shimmer"></div>
          </div>
        </div>`
      )
      .join("");
    els.loadingState.innerHTML = html;
  }

  function setLoading(isLoading) {
    els.loadingState.hidden = !isLoading;
    els.loadingState.setAttribute("aria-busy", String(isLoading));
    if (isLoading) {
      els.countryGrid.hidden = true;
      els.emptyState.hidden = true;
      els.resultsSummary.textContent = "Loading countries…";
      els.dataSourceBadge.hidden = true;
    }
  }

  function updateSourceUI(usingFallback, errorMessage = "") {
    state.usingFallback = usingFallback;
    els.dataSourceBadge.hidden = false;

    if (usingFallback) {
      els.dataSourceBadge.classList.add("is-fallback");
      els.dataSourceText.textContent = "Sample Data";
      els.statusBanner.hidden = false;
      els.statusBannerText.textContent =
        errorMessage ||
        "Couldn't reach the live REST Countries API right now. Showing a curated sample dataset so you can keep exploring.";
    } else {
      els.dataSourceBadge.classList.remove("is-fallback");
      els.dataSourceText.textContent = "Live API";
      els.statusBanner.hidden = true;
    }
  }

  function getFilteredAndSortedCountries() {
    const query = state.searchQuery.trim().toLowerCase();

    const filtered = state.countries.filter((country) => {
      const displayRegion = getDisplayRegion(country);
      const matchesRegion =
        state.selectedRegion === "All" || displayRegion === state.selectedRegion;

      if (!matchesRegion) return false;
      if (!query) return true;

      const common = (country?.name?.common || "").toLowerCase();
      const official = (country?.name?.official || "").toLowerCase();
      return common.includes(query) || official.includes(query);
    });

    filtered.sort((a, b) => {
      switch (state.sortBy) {
        case "name-desc":
          return getCountryName(b).localeCompare(getCountryName(a));
        case "pop-desc":
          return (b.population || 0) - (a.population || 0);
        case "pop-asc":
          return (a.population || 0) - (b.population || 0);
        case "name-asc":
        default:
          return getCountryName(a).localeCompare(getCountryName(b));
      }
    });

    return filtered;
  }

  function updateControlStates() {
    const hasFilterChanges =
      state.searchQuery.trim() !== "" ||
      state.selectedRegion !== "All" ||
      state.sortBy !== "name-asc";

    els.resetBtn.disabled = !hasFilterChanges;
    els.clearSearchBtn.hidden = state.searchQuery.length === 0;
    els.regionSelect.value = state.selectedRegion;
    els.sortSelect.value = state.sortBy;

    els.regionChips.forEach((chip) => {
      const isActive = chip.dataset.region === state.selectedRegion;
      chip.classList.toggle("active", isActive);
      chip.setAttribute("aria-selected", String(isActive));
    });
  }

  function renderCountries() {
    const list = getFilteredAndSortedCountries();
    const totalPop = list.reduce((sum, c) => sum + (Number(c.population) || 0), 0);

    els.statCount.textContent = numberFormatter.format(list.length);
    els.statPopulation.textContent = list.length > 0 ? compactFormatter.format(totalPop) : "0";

    const regionLabel =
      state.selectedRegion === "All" ? "all regions" : state.selectedRegion;
    const querySuffix = state.searchQuery.trim()
      ? ` matching “${state.searchQuery.trim()}”`
      : "";
    els.resultsSummary.innerHTML = `Showing <strong>${numberFormatter.format(
      list.length
    )}</strong> of <strong>${numberFormatter.format(
      state.countries.length
    )}</strong> ${list.length === 1 ? "country" : "countries"} in ${escapeHtml(
      regionLabel
    )}${escapeHtml(querySuffix)}`;

    updateControlStates();

    if (list.length === 0) {
      els.countryGrid.hidden = true;
      els.countryGrid.innerHTML = "";
      els.emptyState.hidden = false;
      els.emptyMessage.textContent = state.searchQuery.trim()
        ? `We couldn't find any countries matching “${state.searchQuery.trim()}”${
            state.selectedRegion !== "All" ? ` in ${state.selectedRegion}` : ""
          }. Try a different search term or reset your filters.`
        : `No countries were found in ${state.selectedRegion}. Try choosing another region or resetting your filters.`;
      return;
    }

    els.emptyState.hidden = true;
    els.countryGrid.hidden = false;

    const fragment = document.createDocumentFragment();
    list.forEach((country) => {
      const name = getCountryName(country);
      const displayRegion = getDisplayRegion(country);
      const capital = getCapitalText(country);
      const population = numberFormatter.format(country.population || 0);
      const flagSrc = getFlagSrc(country);
      const flagAlt = country?.flags?.alt || `Flag of ${name}`;

      const card = document.createElement("button");
      card.type = "button";
      card.className = "country-card";
      card.setAttribute("aria-label", `View details for ${name}`);

      card.innerHTML = `
        <div class="card-flag-wrap">
          <img class="card-flag" loading="lazy" decoding="async" src="${escapeHtml(
            flagSrc
          )}" alt="${escapeHtml(flagAlt)}" />
          <span class="card-region-tag">${escapeHtml(displayRegion)}</span>
        </div>
        <div class="card-body">
          <h3 class="card-title">${escapeHtml(name)}</h3>
          <ul class="card-meta">
            <li>
              <span class="meta-label">Capital</span>
              <span class="meta-value" title="${escapeHtml(capital)}">${escapeHtml(
                capital
              )}</span>
            </li>
            <li>
              <span class="meta-label">Region</span>
              <span class="meta-value">${escapeHtml(displayRegion)}</span>
            </li>
            <li>
              <span class="meta-label">Population</span>
              <span class="meta-value">${escapeHtml(population)}</span>
            </li>
          </ul>
          <div class="card-footer">
            <span>View details</span>
            <svg class="card-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M5 12h14"></path>
              <path d="m13 5 7 7-7 7"></path>
            </svg>
          </div>
        </div>
      `;

      const img = card.querySelector(".card-flag");
      attachFlagFallback(img, country);

      card.addEventListener("click", () => openModal(country, card));
      fragment.appendChild(card);
    });

    els.countryGrid.innerHTML = "";
    els.countryGrid.appendChild(fragment);
  }

  /* ---------- Modal ---------- */

  function populateTagList(container, items) {
    container.innerHTML = "";
    items.forEach((item) => {
      const span = document.createElement("span");
      span.className = "tag-pill";
      span.textContent = item;
      container.appendChild(span);
    });
  }

  function openModal(country, triggerEl) {
    state.lastFocusedCard = triggerEl || document.activeElement;

    const name = getCountryName(country);
    const official = country?.name?.official || "";
    const displayRegion = getDisplayRegion(country);

    els.modalFlag.src = getFlagSrc(country);
    els.modalFlag.alt = country?.flags?.alt || `Flag of ${name}`;
    attachFlagFallback(els.modalFlag, country);

    els.modalRegionBadge.textContent = displayRegion;
    els.modalCodeBadge.textContent = country.cca3 || "—";
    els.modalCodeBadge.hidden = !country.cca3;
    els.modalCountryName.textContent = name;
    els.modalOfficialName.textContent =
      official && official !== name ? official : "Official country profile";

    els.modalCapital.textContent = getCapitalText(country);
    els.modalPopulation.textContent = numberFormatter.format(country.population || 0);
    els.modalRegion.textContent =
      country.region && country.region !== displayRegion
        ? `${displayRegion} (${country.region})`
        : displayRegion;
    els.modalSubregion.textContent = country.subregion || "N/A";
    els.modalCurrency.textContent = getCurrenciesText(country);

    populateTagList(els.modalLanguages, getLanguagesList(country));
    populateTagList(els.modalTimezones, getTimezonesList(country));

    els.detailModal.hidden = false;
    document.body.classList.add("modal-open");
    els.closeModalBtn.focus();
  }

  function closeModal() {
    if (els.detailModal.hidden) return;
    els.detailModal.hidden = true;
    document.body.classList.remove("modal-open");
    if (state.lastFocusedCard && typeof state.lastFocusedCard.focus === "function") {
      state.lastFocusedCard.focus();
    }
  }

  /* ---------- Actions ---------- */

  function resetFilters() {
    state.searchQuery = "";
    state.selectedRegion = "All";
    state.sortBy = "name-asc";
    els.searchInput.value = "";
    renderCountries();
  }

  async function fetchCountries() {
    setLoading(true);
    els.statusBanner.hidden = true;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
      const response = await fetch(API_URL, { signal: controller.signal });
      if (!response.ok) {
        throw new Error(`API returned status ${response.status}`);
      }
      const data = await response.json();
      if (!Array.isArray(data) || data.length === 0) {
        const apiError = data?.errors?.[0]?.message || data?.message;
        throw new Error(apiError || "API returned an unexpected or empty dataset");
      }

      state.countries = data;
      updateSourceUI(false);
    } catch (err) {
      console.warn("REST Countries API fetch failed, using fallback sample data:", err);
      state.countries = Array.isArray(window.FALLBACK_COUNTRIES)
        ? window.FALLBACK_COUNTRIES
        : [];
      let reason =
        "Unable to connect to the live REST Countries API. Showing a curated sample dataset instead.";
      if (err?.name === "AbortError") {
        reason =
          "The live REST Countries API timed out. Showing a curated sample dataset instead.";
      } else if (err?.message && /deprecated/i.test(err.message)) {
        reason =
          "The REST Countries v3.1 API endpoint reported deprecation. Showing a curated sample dataset so you can keep exploring.";
      }
      updateSourceUI(true, reason);
    } finally {
      clearTimeout(timeoutId);
      setLoading(false);
      renderCountries();
    }
  }

  /* ---------- Events ---------- */

  function bindEvents() {
    els.searchInput.addEventListener("input", (event) => {
      state.searchQuery = event.target.value;
      renderCountries();
    });

    els.clearSearchBtn.addEventListener("click", () => {
      state.searchQuery = "";
      els.searchInput.value = "";
      els.searchInput.focus();
      renderCountries();
    });

    els.regionSelect.addEventListener("change", (event) => {
      state.selectedRegion = event.target.value;
      renderCountries();
    });

    els.regionChips.forEach((chip) => {
      chip.addEventListener("click", () => {
        state.selectedRegion = chip.dataset.region;
        renderCountries();
      });
    });

    els.sortSelect.addEventListener("change", (event) => {
      state.sortBy = event.target.value;
      renderCountries();
    });

    els.resetBtn.addEventListener("click", resetFilters);
    els.emptyResetBtn.addEventListener("click", resetFilters);
    els.retryBtn.addEventListener("click", fetchCountries);

    els.closeModalBtn.addEventListener("click", closeModal);
    els.detailModal.addEventListener("click", (event) => {
      if (event.target === els.detailModal) {
        closeModal();
      }
    });

    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !els.detailModal.hidden) {
        closeModal();
      }
    });
  }

  /* ---------- Init ---------- */

  renderSkeletons(8);
  bindEvents();
  fetchCountries();
})();
