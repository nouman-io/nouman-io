#!/usr/bin/env node
/**
 * Honest, minimal GitHub profile SVG generator.
 * Produces 4 dark/light SVGs in assets/cards/:
 *   - stats-dark.svg / stats-light.svg   (exact activity counts + language share)
 *   - streak-dark.svg / streak-light.svg (52-week heatmap from live dates + streaks)
 *
 * Fetches live GitHub GraphQL data when GITHUB_TOKEN or GH_TOKEN is set;
 * otherwise renders from cached data/stats.json.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "data");
const OUT_DIR = path.join(ROOT, "assets", "cards");

fs.mkdirSync(OUT_DIR, { recursive: true });

const FONT =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif';
const MONO =
  'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace';

const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const THEMES = {
  dark: {
    bg: "#0d1117",
    surface: "#161b22",
    border: "#30363d",
    text: "#e6edf3",
    muted: "#8b949e",
    dim: "#6e7681",
    accent: "#3fb950",
    heat: ["#161b22", "#0e4429", "#006d32", "#26a641", "#39d353"],
    track: "#21262d",
  },
  light: {
    bg: "#ffffff",
    surface: "#f6f8fa",
    border: "#d0d7de",
    text: "#1f2328",
    muted: "#57606a",
    dim: "#6e7781",
    accent: "#1a7f37",
    heat: ["#ebedf0", "#9be9a8", "#40c463", "#30a14e", "#216e39"],
    track: "#eaeef2",
  },
};

const LANG_COLORS = {
  TypeScript: "#3178c6",
  JavaScript: "#f1e05a",
  Python: "#3572a5",
  HTML: "#e34c26",
  CSS: "#563d7c",
  TeX: "#3d6117",
  "C++": "#f34b7d",
  "C#": "#178600",
  Shell: "#89e051",
};

const langColor = (name, fallback) => LANG_COLORS[name] || fallback;

function formatShortDate(iso) {
  if (!iso) return "";
  const d = new Date(iso + "T00:00:00Z");
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

function monthName(iso) {
  const d = new Date(iso + "T00:00:00Z");
  return d.toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
}

// ---------------------------------------------------------------------------
// Live GitHub GraphQL Fetch (optional; used by GitHub Actions daily cron)
// ---------------------------------------------------------------------------
async function fetchLiveStats(base, token) {
  if (!token) return null;
  const query = `
    query($login: String!) {
      user(login: $login) {
        name
        location
        contributionsCollection {
          totalCommitContributions
          restrictedContributionsCount
          totalPullRequestContributions
          totalIssueContributions
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays {
                date
                contributionCount
                contributionLevel
              }
            }
          }
        }
        repositories(first: 100, ownerAffiliations: OWNER, isFork: false, orderBy: {field: STARGAZERS, direction: DESC}) {
          totalCount
          nodes {
            stargazerCount
            languages(first: 8, orderBy: {field: SIZE, direction: DESC}) {
              edges {
                size
                node { name }
              }
            }
          }
        }
        pinnedItems(first: 4, types: REPOSITORY) {
          nodes {
            ... on Repository {
              name
              description
              url
              primaryLanguage { name }
              repositoryTopics(first: 3) {
                nodes { topic { name } }
              }
            }
          }
        }
      }
    }
  `;

  try {
    const res = await fetch("https://api.github.com/graphql", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        "User-Agent": "nouman-io-profile-generator",
      },
      body: JSON.stringify({ query, variables: { login: base.username } }),
    });
    if (!res.ok) {
      console.warn(`GitHub API HTTP ${res.status}, using cached stats.json`);
      return null;
    }
    const json = await res.json();
    const u = json?.data?.user;
    if (!u) return null;

    const cc = u.contributionsCollection;
    const cal = cc.contributionCalendar;
    const days = cal.weeks.flatMap((w) => w.contributionDays);

    let longest = 0;
    let longestRange = "";
    let run = 0;
    let runStart = null;
    for (const d of days) {
      if (d.contributionCount > 0) {
        if (run === 0) runStart = d.date;
        run++;
        if (run > longest) {
          longest = run;
          longestRange = `${formatShortDate(runStart)} – ${formatShortDate(d.date)}`;
        }
      } else {
        run = 0;
        runStart = null;
      }
    }

    let current = 0;
    let currStart = null;
    let currEnd = null;
    for (let i = days.length - 1; i >= 0; i--) {
      const d = days[i];
      if (d.contributionCount > 0) {
        if (!currEnd) currEnd = d.date;
        currStart = d.date;
        current++;
      } else if (i !== days.length - 1) {
        break;
      }
    }

    let totalStars = 0;
    const langSizes = new Map();
    for (const repo of u.repositories.nodes) {
      totalStars += repo.stargazerCount || 0;
      for (const edge of repo.languages?.edges || []) {
        const name = edge.node.name;
        langSizes.set(name, (langSizes.get(name) || 0) + edge.size);
      }
    }
    const topLangs = [...langSizes.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    const totalBytes = topLangs.reduce((s, [, v]) => s + v, 0) || 1;
    const languages = topLangs.map(([name, size]) => ({
      name,
      percent: Number(((size / totalBytes) * 100).toFixed(1)),
    }));

    const pinned = u.pinnedItems?.nodes || [];
    const projects =
      pinned.length >= 2
        ? pinned.slice(0, 4).map((p) => ({
            name: p.name,
            description: p.description || "",
            language: p.primaryLanguage?.name || "Code",
            tags: (p.repositoryTopics?.nodes || [])
              .map((t) => t.topic.name)
              .slice(0, 3),
            url: p.url,
          }))
        : base.projects;

    const levelMap = {
      NONE: 0,
      FIRST_QUARTILE: 1,
      SECOND_QUARTILE: 2,
      THIRD_QUARTILE: 3,
      FOURTH_QUARTILE: 4,
    };

    return {
      ...base,
      name: u.name || base.name,
      location: u.location || base.location,
      stats: {
        commits:
          (cc.totalCommitContributions || 0) +
          (cc.restrictedContributionsCount || 0),
        prs: cc.totalPullRequestContributions || 0,
        issues: cc.totalIssueContributions || 0,
        stars: totalStars,
        repos: u.repositories.totalCount || 0,
      },
      languages: languages.length ? languages : base.languages,
      streak: {
        total: cal.totalContributions,
        current,
        currentRange:
          current > 0
            ? `${formatShortDate(currStart)} – ${formatShortDate(currEnd)}`
            : "None",
        longest,
        longestRange: longestRange || "Last 365 days",
      },
      projects,
      calendar: cal.weeks.map((w) =>
        w.contributionDays.map((d) => ({
          date: d.date,
          count: d.contributionCount,
          level: levelMap[d.contributionLevel] ?? 0,
        }))
      ),
    };
  } catch (err) {
    console.warn("Live GitHub fetch failed, using cached stats.json:", err.message);
    return null;
  }
}

// ---------------------------------------------------------------------------
// 1. STATS & LANGUAGES CARD (exact numbers, linear stacked bar, zero hype)
// ---------------------------------------------------------------------------
function renderStatsCard(data, themeName) {
  const t = THEMES[themeName];
  const W = 860;
  const H = 196;
  const gap = 16;
  const leftW = 412;
  const rightX = leftW + gap;
  const rightW = W - rightX;

  const metrics = [
    ["Commits (12 mo)", data.stats.commits],
    ["Pull requests", data.stats.prs],
    ["Issues opened", data.stats.issues],
    ["Stars earned", data.stats.stars],
    ["Public repositories", data.stats.repos],
  ];

  const metricRows = metrics
    .map(([label, val], i) => {
      const y = 74 + i * 24;
      return `
  <text x="24" y="${y}" font-size="13" fill="${t.muted}">${esc(label)}</text>
  <text x="${leftW - 24}" y="${y}" font-size="13" font-weight="600" fill="${t.text}" text-anchor="end" font-family="${MONO}">${Number(val).toLocaleString()}</text>`;
    })
    .join("");

  const langs = data.languages.slice(0, 5);
  const barX = rightX + 24;
  const barY = 58;
  const barW = rightW - 48;
  const barH = 10;
  const sumPct = langs.reduce((s, l) => s + l.percent, 0) || 1;

  let cursor = barX;
  const segments = langs
    .map((l, idx) => {
      const w =
        idx === langs.length - 1
          ? barX + barW - cursor
          : Math.max(2, (l.percent / sumPct) * barW);
      const x = cursor;
      cursor += w;
      return `<rect x="${x.toFixed(1)}" y="${barY}" width="${Math.max(0, w).toFixed(1)}" height="${barH}" fill="${langColor(l.name, t.dim)}"><title>${esc(l.name)}: ${l.percent.toFixed(1)}%</title></rect>`;
    })
    .join("");

  const langRows = langs
    .map((l, i) => {
      const y = 94 + i * 22;
      return `
  <circle cx="${barX + 5}" cy="${y - 4}" r="4.5" fill="${langColor(l.name, t.dim)}"/>
  <text x="${barX + 18}" y="${y}" font-size="13" fill="${t.text}">${esc(l.name)}</text>
  <text x="${barX + barW}" y="${y}" font-size="12.5" fill="${t.muted}" text-anchor="end" font-family="${MONO}">${l.percent.toFixed(1)}%</text>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="GitHub Activity and Top Languages">
  <title>GitHub Activity and Top Languages</title>
  <defs>
    <clipPath id="langBar">
      <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="5"/>
    </clipPath>
    <style>
      text { font-family: ${FONT}; }
    </style>
  </defs>

  <rect x="0.5" y="0.5" width="${leftW - 1}" height="${H - 1}" rx="6" fill="${t.bg}" stroke="${t.border}"/>
  <text x="24" y="34" font-size="14" font-weight="600" fill="${t.text}">Activity</text>
  <text x="${leftW - 24}" y="34" font-size="11.5" fill="${t.dim}" text-anchor="end">@${esc(data.username)}</text>
  <line x1="24" y1="48" x2="${leftW - 24}" y2="48" stroke="${t.border}"/>
  ${metricRows}

  <rect x="${rightX + 0.5}" y="0.5" width="${rightW - 1}" height="${H - 1}" rx="6" fill="${t.bg}" stroke="${t.border}"/>
  <text x="${barX}" y="34" font-size="14" font-weight="600" fill="${t.text}">Top Languages</text>
  <text x="${barX + barW}" y="34" font-size="11.5" fill="${t.dim}" text-anchor="end">by repo bytes</text>
  <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="5" fill="${t.track}"/>
  <g clip-path="url(#langBar)">${segments}</g>
  ${langRows}
</svg>`;
}

// ---------------------------------------------------------------------------
// 2. CONTRIBUTION HEATMAP CARD (real dates, native hover <title> tooltips)
// ---------------------------------------------------------------------------
function renderStreakCard(data, themeName) {
  const t = THEMES[themeName];
  const W = 860;
  const H = 190;

  const allWeeks = Array.isArray(data.calendar) ? data.calendar : [];
  const weeks = allWeeks.slice(-52);
  const cell = 10;
  const gap = 2.5;
  const step = cell + gap;
  const gx0 = 44;
  const gy0 = 64;

  let lastMonth = "";
  let lastLabelX = -100;
  let monthLabels = "";
  let cells = "";

  for (let w = 0; w < weeks.length; w++) {
    const days = weeks[w] || [];
    const firstDate = days[0]?.date;
    if (firstDate) {
      const m = monthName(firstDate);
      const lx = gx0 + w * step;
      if (m !== lastMonth && lx - lastLabelX >= 32) {
        monthLabels += `<text x="${lx.toFixed(1)}" y="${gy0 - 8}" font-size="10.5" fill="${t.muted}">${m}</text>`;
        lastMonth = m;
        lastLabelX = lx;
      }
    }
    for (let d = 0; d < days.length; d++) {
      const day = days[d];
      const level = Math.min(4, Math.max(0, day?.level ?? 0));
      const x = (gx0 + w * step).toFixed(1);
      const y = (gy0 + d * step).toFixed(1);
      const count = day?.count ?? 0;
      const tip = day?.date
        ? `${day.date}: ${count} contribution${count === 1 ? "" : "s"}`
        : `${count} contributions`;
      cells += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2" fill="${t.heat[level]}"><title>${esc(tip)}</title></rect>`;
    }
  }

  const sideX = 712;
  const legendX = gx0 + weeks.length * step - 98;
  const legendY = gy0 + 7 * step + 12;
  const legendSwatches = t.heat
    .map(
      (c, i) =>
        `<rect x="${(legendX + 34 + i * 13).toFixed(1)}" y="${legendY - 8}" width="10" height="10" rx="2" fill="${c}"/>`
    )
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="52-week contribution heatmap">
  <title>52-week contribution heatmap</title>
  <defs>
    <style>
      text { font-family: ${FONT}; }
    </style>
  </defs>

  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="6" fill="${t.bg}" stroke="${t.border}"/>
  <text x="24" y="34" font-size="14" font-weight="600" fill="${t.text}">Contributions</text>
  <text x="${W - 24}" y="34" font-size="11.5" fill="${t.dim}" text-anchor="end">last 52 weeks · updated daily</text>

  ${monthLabels}
  <text x="${gx0 - 8}" y="${(gy0 + step + 8.5).toFixed(1)}" font-size="9.5" fill="${t.dim}" text-anchor="end">Mon</text>
  <text x="${gx0 - 8}" y="${(gy0 + 3 * step + 8.5).toFixed(1)}" font-size="9.5" fill="${t.dim}" text-anchor="end">Wed</text>
  <text x="${gx0 - 8}" y="${(gy0 + 5 * step + 8.5).toFixed(1)}" font-size="9.5" fill="${t.dim}" text-anchor="end">Fri</text>
  ${cells}

  <text x="${legendX}" y="${legendY}" font-size="10" fill="${t.dim}">Less</text>
  ${legendSwatches}
  <text x="${legendX + 104}" y="${legendY}" font-size="10" fill="${t.dim}">More</text>

  <line x1="${sideX - 16}" y1="54" x2="${sideX - 16}" y2="162" stroke="${t.border}"/>
  <text x="${sideX}" y="72" font-size="20" font-weight="700" fill="${t.accent}" font-family="${MONO}">${Number(data.streak.total).toLocaleString()}</text>
  <text x="${sideX}" y="86" font-size="10.5" fill="${t.muted}">total contributions</text>

  <text x="${sideX}" y="114" font-size="15" font-weight="600" fill="${t.text}" font-family="${MONO}">${data.streak.current}d</text>
  <text x="${sideX}" y="128" font-size="10.5" fill="${t.muted}">current · ${esc(data.streak.currentRange)}</text>

  <text x="${sideX}" y="154" font-size="15" font-weight="600" fill="${t.text}" font-family="${MONO}">${data.streak.longest}d</text>
  <text x="${sideX}" y="168" font-size="10.5" fill="${t.muted}">longest · ${esc(data.streak.longestRange)}</text>
</svg>`;
}

function validateSvg(name, svg) {
  assert.ok(svg.startsWith("<svg ") && svg.endsWith("</svg>"), `${name}: invalid SVG wrapper`);
  assert.ok(!svg.includes("NaN") && !svg.includes("undefined"), `${name}: contains NaN/undefined`);
}

async function main() {
  const baseStats = JSON.parse(
    fs.readFileSync(path.join(DATA_DIR, "stats.json"), "utf8")
  );
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
  const live = await fetchLiveStats(baseStats, token);
  const data = live || baseStats;

  if (live) {
    fs.writeFileSync(
      path.join(DATA_DIR, "stats.json"),
      JSON.stringify(live, null, 2) + "\n"
    );
    console.log("Updated data/stats.json with live GitHub GraphQL stats.");
  }

  for (const theme of ["dark", "light"]) {
    const statsSvg = renderStatsCard(data, theme);
    const streakSvg = renderStreakCard(data, theme);
    validateSvg(`stats-${theme}.svg`, statsSvg);
    validateSvg(`streak-${theme}.svg`, streakSvg);
    fs.writeFileSync(path.join(OUT_DIR, `stats-${theme}.svg`), statsSvg);
    fs.writeFileSync(path.join(OUT_DIR, `streak-${theme}.svg`), streakSvg);
  }

  console.log("Generated and validated 4 SVGs in assets/cards/.");
}

main();
