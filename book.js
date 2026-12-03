const ROMANS = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII", "XIII"];
const BOOK_COUNT = ROMANS.length;
const ROMAN_PATTERN = "XIII|XII|XI|X|IX|VIII|VII|VI|V|IV|III|II|I";

const bookSelect = document.getElementById("book-select");
const sectionSelect = document.getElementById("section-select");
const titleEl = document.getElementById("book-title");
const metaEl = document.getElementById("book-meta");
const passagesEl = document.getElementById("passages");
const pagerEl = document.getElementById("book-pager");

let loadedBook = null;
let loadedCount = 0;
let applying = false;

function pad(n) {
    return String(n).padStart(2, "0");
}

function romanFor(book) {
    return ROMANS[book - 1];
}

function bookFromRoman(roman) {
    const index = ROMANS.indexOf(String(roman).toUpperCase());
    return index === -1 ? null : index + 1;
}

function parseRef(raw) {
    if (!raw) return null;
    const value = decodeURIComponent(String(raw).trim()).replace(/^[#?]/, "");
    const match = value.match(new RegExp(`^(?:${ROMAN_PATTERN}|\\d+)(?:\\.(\\d+))?$`, "i"));
    if (!match) return null;

    const bookToken = match[0].split(".")[0];
    const book = /^\d+$/.test(bookToken) ? Number(bookToken) : bookFromRoman(bookToken);
    if (!book || book < 1 || book > BOOK_COUNT) return null;

    const section = match[1] ? Number(match[1]) : null;
    return { book, section: section && section > 0 ? section : null };
}

function locationRef() {
    if (location.hash && location.hash.length > 1) {
        const fromHash = parseRef(location.hash.slice(1));
        if (fromHash) return fromHash;
    }

    const params = new URLSearchParams(location.search);
    if (params.has("ref")) {
        const fromRef = parseRef(params.get("ref"));
        if (fromRef) return fromRef;
    }
    if (params.has("book")) {
        const fromQuery = parseRef(
            `${params.get("book")}${params.has("section") ? `.${params.get("section")}` : ""}`
        );
        if (fromQuery) return fromQuery;
    }

    const first = location.search.replace(/^\?/, "").split("&")[0];
    if (first && !first.includes("=")) {
        const fromBare = parseRef(first);
        if (fromBare) return fromBare;
    }

    return { book: 1, section: null };
}

function refId(book, section) {
    const roman = romanFor(book);
    return section ? `${roman}.${section}` : roman;
}

function canonicalUrl(book, section) {
    const url = new URL(location.href);
    url.search = "";
    url.hash = refId(book, section);
    return url;
}

function setLocation(book, section, replace) {
    const url = canonicalUrl(book, section);
    const next = url.pathname + url.hash;
    const current = location.pathname + location.hash;
    if (next === current && !location.search) return;
    if (replace) history.replaceState(null, "", url);
    else history.pushState(null, "", url);
}

function escapeHtml(text) {
    return String(text ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

function buildBookSelect() {
    bookSelect.innerHTML = ROMANS.map((roman, i) =>
        `<option value="${i + 1}">Book ${roman}</option>`
    ).join("");
}

function buildSectionSelect(book, count, selected) {
    const roman = romanFor(book);
    sectionSelect.innerHTML = Array.from({ length: count }, (_, i) => {
        const n = i + 1;
        return `<option value="${n}">${roman}.${n}</option>`;
    }).join("");
    sectionSelect.value = String(selected || 1);
    sectionSelect.disabled = count === 0;
}

function renderPager(book) {
    const prev = book > 1
        ? `<a class="btn btn-outline-dark" href="#${romanFor(book - 1)}">Previous: Book ${romanFor(book - 1)}</a>`
        : "<span></span>";
    const next = book < BOOK_COUNT
        ? `<a class="btn btn-outline-dark" href="#${romanFor(book + 1)}">Next: Book ${romanFor(book + 1)}</a>`
        : "<span></span>";
    pagerEl.innerHTML = prev + next;
}

function renderPassages(book, chapters) {
    const roman = romanFor(book);
    passagesEl.innerHTML = chapters.map((chapter, i) => {
        const n = i + 1;
        const id = `${roman}.${n}`;
        const title = chapter.title
            ? `<p class="passage-title mb-2">${escapeHtml(chapter.title)}</p>`
            : "";
        return `
            <article class="passage px-3 px-md-4 py-4" id="${id}">
                <div class="passage-head d-flex align-items-baseline gap-3 mb-3">
                    <a class="passage-num" href="#${id}">${id}</a>
                    <a class="share-link" href="#${id}" data-ref="${id}">Share</a>
                </div>
                <div class="row g-0">
                    <div class="col-md-6 pe-md-4 pb-3 pb-md-0 original">
                        <div class="d-md-none small text-uppercase mb-2 col-label">Original</div>
                        ${title}
                        <p>${escapeHtml(chapter.original)}</p>
                    </div>
                    <div class="col-md-6 ps-md-4 modern">
                        <div class="d-md-none small text-uppercase mb-2 col-label">Modern English</div>
                        ${title}
                        <p>${escapeHtml(chapter.modern)}</p>
                    </div>
                </div>
            </article>`;
    }).join("");
}

function scrollToSection(book, section) {
    if (!section) {
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
    }
    const el = document.getElementById(refId(book, section));
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

async function copyShareUrl(ref) {
    const parsed = parseRef(ref);
    const url = canonicalUrl(parsed.book, parsed.section).toString();
    try {
        await navigator.clipboard.writeText(url);
        return true;
    } catch {
        const input = document.createElement("input");
        input.value = url;
        document.body.append(input);
        input.select();
        const ok = document.execCommand("copy");
        input.remove();
        return ok;
    }
}

async function loadFromLocation(replace) {
    const { book, section: requested } = locationRef();
    const roman = romanFor(book);

    applying = true;
    bookSelect.value = String(book);
    renderPager(book);
    titleEl.textContent = `Book ${roman}`;
    document.title = `Book ${roman} · The Confessions of Saint Augustine`;

    try {
        if (loadedBook !== book) {
            metaEl.textContent = "Loading…";
            passagesEl.innerHTML = "";
            const response = await fetch(`json/book-${pad(book)}.json`);
            if (!response.ok) throw new Error(`Could not load Book ${roman}`);
            const chapters = await response.json();
            loadedBook = book;
            loadedCount = chapters.length;
            metaEl.textContent = `${chapters.length} chapters, original and modern English side by side.`;
            renderPassages(book, chapters);
        }

        const section = requested && requested <= loadedCount ? requested : null;
        buildSectionSelect(book, loadedCount, section || 1);
        setLocation(book, section, replace);
        requestAnimationFrame(() => scrollToSection(book, section));
    } catch (error) {
        loadedBook = null;
        loadedCount = 0;
        buildSectionSelect(book, 0, 1);
        metaEl.textContent = error.message || "Could not load this book.";
        passagesEl.innerHTML = "";
    } finally {
        applying = false;
    }
}

buildBookSelect();

bookSelect.addEventListener("change", () => {
    if (applying) return;
    setLocation(Number(bookSelect.value), null);
    loadFromLocation();
});

sectionSelect.addEventListener("change", () => {
    if (applying) return;
    setLocation(Number(bookSelect.value), Number(sectionSelect.value));
    loadFromLocation();
});

passagesEl.addEventListener("click", async (event) => {
    const button = event.target.closest(".share-link");
    if (!button) return;
    event.preventDefault();
    const ok = await copyShareUrl(button.dataset.ref);
    if (!ok) return;
    button.classList.add("copied");
    button.textContent = "Copied";
    setTimeout(() => {
        button.classList.remove("copied");
        button.textContent = "Share";
    }, 1500);
});

window.addEventListener("hashchange", () => loadFromLocation());
window.addEventListener("popstate", () => loadFromLocation());
loadFromLocation(true);
