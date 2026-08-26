const TZ = "Pacific/Auckland";

function blank() {
    return { cowCount: 0, grassOn: false, startDate: null, history: [] };
}

function todayISO() {
    return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

function formatToday() {
    return new Intl.DateTimeFormat("en-GB", {
        timeZone: TZ,
        weekday: "short",
        day: "2-digit",
        month: "short",
        year: "numeric",
    }).format(new Date());
}

function daysStayed(startDate, endDate = todayISO()) {
    const start = Date.parse(startDate + "T00:00:00");
    const end = Date.parse(endDate + "T00:00:00");
    if (Number.isNaN(start) || Number.isNaN(end) || end < start) {
        return 0;
    }
    return Math.round((end - start) / 86400000) + 1;
}

function daysLabel(days) {
    return days === 1 ? "1 day" : days + " days";
}

function cowsLabel(n) {
    return n === 1 ? "1 cow" : n + " cows";
}

function stayTone(days) {
    if (days >= 21) return "long";
    if (days >= 8) return "mid";
    return "fresh";
}

function formatDay(iso) {
    if (!iso) {
        return "";
    }
    const [year, month, day] = iso.split("-").map(Number);
    return new Intl.DateTimeFormat("en-GB", {
        timeZone: "UTC",
        day: "numeric",
        month: "short",
        year: "numeric",
    }).format(new Date(Date.UTC(year, month - 1, day)));
}

function parseHistory(raw) {
    if (!Array.isArray(raw)) {
        return [];
    }
    return raw.slice(0, 80).map((item) => ({
        cows: Math.max(0, Number(item.cows ?? item.cowCount) || 0),
        days: Math.max(0, Number(item.days) || 0),
        startDate: item.startDate || null,
        endDate: item.endDate || null,
    })).filter((item) => item.startDate && item.endDate);
}

function escapeHtml(value) {
    return String(value ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

function formatVisitAt(iso) {
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) {
        return "";
    }
    return new Intl.DateTimeFormat("en-NZ", {
        timeZone: TZ,
        weekday: "short",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true,
    }).format(date);
}

async function requestPaddock(method, body) {
    const res = await fetch("/api/paddock", {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    if (!text) {
        throw new Error("Empty response from server.");
    }
    const data = JSON.parse(text);
    if (!res.ok) {
        throw new Error(data.error || "Could not reach Upstash.");
    }
    return {
        cowCount: Math.max(0, Number(data.cowCount) || 0),
        grassOn: Boolean(data.grassOn),
        startDate: data.startDate || null,
        history: parseHistory(data.history),
    };
}

async function loadPaddock() {
    return requestPaddock("GET");
}

async function savePaddock(paddock) {
    return requestPaddock("POST", paddock);
}

async function recordVisit() {
    const res = await fetch("/api/visits", { method: "POST" });
    const text = await res.text();
    if (!text) {
        throw new Error("Empty response from server.");
    }
    const data = JSON.parse(text);
    if (!res.ok) {
        throw new Error(data.error || "Could not reach Upstash.");
    }
    return Array.isArray(data.visits) ? data.visits : [];
}

function toast(type, message) {
    const el = document.getElementById("flash");
    if (!el) {
        return;
    }
    el.className = "toast toast-" + type;
    el.hidden = !message;
    el.textContent = message || "";
}

function viewOf(paddock) {
    const today = todayISO();
    const on = paddock.grassOn && Boolean(paddock.startDate);
    const days = on ? daysStayed(paddock.startDate, today) : 0;
    const history = parseHistory(paddock.history);
    return { ...paddock, today, on, days, history };
}

function render(paddock, flash) {
    const view = viewOf(paddock);
    const tone = view.on ? stayTone(view.days) : "empty";
    document.getElementById("today-chip").textContent = formatToday();
    document.getElementById("page").innerHTML = `
        <div id="flash" class="toast toast-${flash?.type || "ok"}" ${flash?.message ? "" : "hidden"}>${flash?.message || ""}</div>
        <section class="hero">
            <div>
                <h1>Paddock</h1>
                <p>Cows stay on grass. Toggle it off to save that stay in history.</p>
            </div>
        </section>
        <section class="stats">
            <article>
                <span>${view.cowCount}</span>
                <small>Cows in paddock</small>
            </article>
            <article>
                <span>${view.days}</span>
                <small>Days on grass</small>
            </article>
        </section>
        <section class="paddock">
            <header class="paddock-head">
                <strong>Paddock</strong>
                <span>${cowsLabel(view.cowCount)}${view.on ? " · Grass · " + daysLabel(view.days) : " · grass off"}</span>
            </header>
            <div class="barn-meta">
                <form class="barn-cows" data-op="cows">
                    <label>
                        Cows in this paddock
                        <input type="number" name="cow_count" min="0" max="9999" step="1" value="${view.cowCount}" required>
                    </label>
                    <button class="btn btn-soft" type="submit">Save</button>
                </form>
                <p class="barn-stat">${view.on ? "Grass for " + daysLabel(view.days) + " since started" : "Toggle grass on to start counting days"}</p>
            </div>
            <div class="cubicle-grid grass-grid">
                <article class="cubicle tone-${tone}">
                    <header>
                        <strong>Grass</strong>
                        <em>${view.on ? "On" : "Off"}</em>
                    </header>
                    ${
                        view.on
                            ? `<div class="stay-counters">
                                <div class="counter"><b>${view.cowCount}</b><small>${view.cowCount === 1 ? "cow" : "cows"}</small></div>
                                <div class="counter" data-live-days data-start="${view.startDate}"><b data-days-count>${view.days}</b><small data-days-unit>${view.days === 1 ? "day" : "days"}</small></div>
                               </div>
                               <form class="date-form" data-op="date">
                                 <label class="date-field">Started
                                   <input type="date" name="start_date" value="${view.startDate}" max="${view.today}" required>
                                 </label>
                               </form>`
                            : `<p class="cow muted">Off · pick a date, then toggle on to count days</p>`
                    }
                    <form class="toggle-form" data-op="toggle">
                        ${
                            view.on
                                ? ""
                                : `<label class="date-field">Start date
                                    <input type="date" name="start_date" value="${view.today}" max="${view.today}" required>
                                   </label>`
                        }
                        <button class="toggle ${view.on ? "is-on" : "is-off"}" type="submit" aria-pressed="${view.on}">
                            <span class="toggle-opt">Off</span>
                            <span class="toggle-knob" aria-hidden="true"></span>
                            <span class="toggle-opt">On</span>
                        </button>
                    </form>
                </article>
            </div>
        </section>
        <section class="history">
            <header class="history-head">
                <strong>History</strong>
                <span>${view.history.length === 1 ? "1 stay" : view.history.length + " stays"}</span>
            </header>
            ${
                view.history.length
                    ? `<div class="history-list">${view.history
                          .map(
                              (item) => `<article>
                        <div>
                            <strong>${cowsLabel(item.cows)}</strong>
                            <small>${formatDay(item.startDate)} – ${formatDay(item.endDate)}</small>
                        </div>
                        <div class="history-days">
                            <b>${item.days}</b>
                            <small>${item.days === 1 ? "day" : "days"}</small>
                        </div>
                      </article>`
                          )
                          .join("")}</div>`
                    : `<p class="muted history-empty">Nothing in history yet. Toggle grass off to save cows and days.</p>`
            }
        </section>
        <section class="visits">
            <header class="history-head">
                <strong>Visits</strong>
                <span>${visits.length === 1 ? "1 visit" : visits.length + " visits"}</span>
            </header>
            ${
                visits.length
                    ? `<div class="visits-list">${visits
                          .map(
                              (item) => `<article>
                        <div>
                            <strong>${escapeHtml(formatVisitAt(item.at))}</strong>
                            <small>${escapeHtml(item.location || "Unknown")}</small>
                        </div>
                        <code>${escapeHtml(item.ip || "unknown")}</code>
                      </article>`
                          )
                          .join("")}</div>`
                    : `<p class="muted history-empty">No visits recorded yet.</p>`
            }
        </section>
    `;
}

let state = blank();
let visits = [];

async function refresh(flash) {
    state = await loadPaddock();
    render(state, flash);
}

function tickDays() {
    document.querySelectorAll("[data-live-days]").forEach((box) => {
        const days = daysStayed(box.dataset.start);
        const count = box.querySelector("[data-days-count]");
        const unit = box.querySelector("[data-days-unit]");
        if (count) count.textContent = String(days);
        if (unit) unit.textContent = days === 1 ? "day" : "days";
    });
}

document.getElementById("page").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.target;
    const op = form.dataset.op;
    const data = new FormData(form);
    try {
        if (op === "cows") {
            const cowCount = Number(data.get("cow_count"));
            if (!Number.isFinite(cowCount) || cowCount < 0) {
                throw new Error("Cow count cannot be negative.");
            }
            state.cowCount = Math.min(9999, Math.floor(cowCount));
            await savePaddock(state);
            await refresh({ type: "ok", message: cowsLabel(state.cowCount) + " in the paddock." });
            return;
        }
        if (op === "date") {
            const startDate = String(data.get("start_date") || "");
            if (!startDate || startDate > todayISO()) {
                throw new Error("Start date cannot be in the future.");
            }
            if (!state.grassOn) {
                throw new Error("Turn grass on first.");
            }
            state.startDate = startDate;
            await savePaddock(state);
            await refresh({ type: "ok", message: "Start date saved. Now " + daysLabel(daysStayed(startDate)) + "." });
            return;
        }
        if (op === "toggle") {
            if (state.grassOn && state.startDate) {
                const endDate = todayISO();
                const days = daysStayed(state.startDate, endDate);
                state.history = [
                    {
                        cows: state.cowCount,
                        days,
                        startDate: state.startDate,
                        endDate,
                    },
                    ...parseHistory(state.history),
                ].slice(0, 80);
                state.grassOn = false;
                state.startDate = null;
                await savePaddock(state);
                await refresh({ type: "ok", message: "Grass off after " + daysLabel(days) + ". Saved to history." });
                return;
            }
            const startDate = String(data.get("start_date") || todayISO());
            if (!startDate || startDate > todayISO()) {
                throw new Error("Start date cannot be in the future.");
            }
            if (state.cowCount < 1) {
                state.cowCount = 1;
            }
            state.grassOn = true;
            state.startDate = startDate;
            await savePaddock(state);
            await refresh({
                type: "ok",
                message: "Grass on. Counting " + daysLabel(daysStayed(startDate)) + " from that date.",
            });
        }
    } catch (err) {
        toast("err", err.message || "Could not save.");
    }
});

document.getElementById("page").addEventListener("change", (event) => {
    const input = event.target;
    if (input.name === "start_date" && input.form?.dataset.op === "date") {
        input.form.requestSubmit();
    }
});

document.getElementById("today-chip").textContent = formatToday();

(async () => {
    const visitTask = recordVisit()
        .then((rows) => {
            visits = rows;
        })
        .catch(() => {
            visits = [];
        });
    try {
        state = await loadPaddock();
        await visitTask;
        render(state);
    } catch (err) {
        await visitTask;
        render(blank(), { type: "err", message: err.message || "Could not load from Upstash." });
    }
})();

setInterval(tickDays, 60000);
