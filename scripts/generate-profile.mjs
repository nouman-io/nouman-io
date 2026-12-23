#!/usr/bin/env node
/**
 * Animated Contribution-Square GitHub Profile README SVG Generator
 * Generates both dark and light mode SVG cards in assets/cards/
 * Fetches live GitHub stats via GraphQL when GITHUB_TOKEN is provided,
 * falling back cleanly to data/stats.json when offline or unauthenticated.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const DATA_DIR = path.join(ROOT, "data");
const OUT_DIR = path.join(ROOT, "assets", "cards");

fs.mkdirSync(OUT_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const esc = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

// Deterministic PRNG for consistent animations & fallback heatmap
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FONT = `ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace`;

// ---------------------------------------------------------------------------
// Themes (Exact dark/light match to the video)
// ---------------------------------------------------------------------------
const THEMES = {
  dark: {
    bg: "#0a0a0c",
    panelBg: "#0d0d10",
    tileBg: "#111115",
    border: "#212128",
    borderStrong: "#2e2e38",
    text: "#f0f3f6",
    muted: "#7d8590",
    dim: "#484f58",
    accent: "#ef4444",
    accentBright: "#ff5555",
    accentSoft: "#ff8c82",
    badgeBg: "#18181f",
    badgeText: "#8b949e",
    // Empty/background square + 7 red intensity steps
    empty: "#171113",
    portrait: [
      "#161012",
      "#360c0f",
      "#611216",
      "#8f191e",
      "#be2226",
      "#e23434",
      "#fa564d",
      "#ff8f82",
    ],
    heat: ["#171214", "#4b1014", "#84191e", "#c92a2a", "#ff3b3b"],
    bars: ["#5e1014", "#8c181d", "#be2327", "#e63535", "#ff524c"],
    waffle: ["#ff3b3b", "#cf222e", "#9e1c23", "#d9d9e0", "#6e7681"],
    glow: "rgba(239, 68, 68, 0.45)",
  },
  light: {
    bg: "#ffffff",
    panelBg: "#f6f8fa",
    tileBg: "#ffffff",
    border: "#d0d7de",
    borderStrong: "#b8c0c9",
    text: "#1f2328",
    muted: "#57606a",
    dim: "#8c959f",
    accent: "#cf222e",
    accentBright: "#e03131",
    accentSoft: "#a40e26",
    badgeBg: "#eff1f3",
    badgeText: "#57606a",
    empty: "#eaeef2",
    portrait: [
      "#eaeef2",
      "#ffd3d3",
      "#ffa8a8",
      "#ff7b7b",
      "#f03e3e",
      "#cf222e",
      "#a40e26",
      "#6e0919",
    ],
    heat: ["#ebedf0", "#ffc9c9", "#ff8787", "#e03131", "#a40e26"],
    bars: ["#ff8787", "#fa5252", "#e03131", "#cf222e", "#a40e26"],
    waffle: ["#cf222e", "#e03131", "#ff8787", "#424a53", "#8c959f"],
    glow: "rgba(207, 34, 46, 0.25)",
  },
};

// ---------------------------------------------------------------------------
// 5x7 Pixel Dot-Matrix Font
// ---------------------------------------------------------------------------
const PIXEL_FONT = {
  N: [
    "10001",
    "11001",
    "10101",
    "10011",
    "10001",
    "10001",
    "10001",
  ],
  O: [
    "01110",
    "10001",
    "10001",
    "10001",
    "10001",
    "10001",
    "01110",
  ],
  U: [
    "10001",
    "10001",
    "10001",
    "10001",
    "10001",
    "10001",
    "01110",
  ],
  M: [
    "10001",
    "11011",
    "10101",
    "10101",
    "10001",
    "10001",
    "10001",
  ],
  A: [
    "01110",
    "10001",
    "10001",
    "11111",
    "10001",
    "10001",
    "10001",
  ],
  S: [
    "01111",
    "10000",
    "10000",
    "01110",
    "00001",
    "00001",
    "11110",
  ],
  J: [
    "00111",
    "00010",
    "00010",
    "00010",
    "10010",
    "10010",
    "01100",
  ],
  I: [
    "11111",
    "00100",
    "00100",
    "00100",
    "00100",
    "00100",
    "11111",
  ],
  D: [
    "11110",
    "10001",
    "10001",
    "10001",
    "10001",
    "10001",
    "11110",
  ],
  E: [
    "11111",
    "10000",
    "10000",
    "11110",
    "10000",
    "10000",
    "11111",
  ],
  V: [
    "10001",
    "10001",
    "10001",
    "10001",
    "10001",
    "01010",
    "00100",
  ],
};

// ---------------------------------------------------------------------------
// Load portrait matrix & base stats
// ---------------------------------------------------------------------------
const portraitData = JSON.parse(
  fs.readFileSync(path.join(DATA_DIR, "portrait.json"), "utf8")
);
const baseStats = JSON.parse(
  fs.readFileSync(path.join(DATA_DIR, "stats.json"), "utf8")
);

// ---------------------------------------------------------------------------
// Optional Live GitHub GraphQL Fetch
// ---------------------------------------------------------------------------
async function fetchLiveStats(username, token) {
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
            name
            description
            url
            stargazerCount
            primaryLanguage { name }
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
      body: JSON.stringify({ query, variables: { login: username } }),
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

    // Compute streaks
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
    // Current streak (allow today to be 0 if day isn't over yet)
    let current = 0;
    let currEnd = null;
    let currStart = null;
    for (let i = days.length - 1; i >= 0; i--) {
      const d = days[i];
      if (d.contributionCount > 0) {
        if (!currEnd) currEnd = d.date;
        currStart = d.date;
        current++;
      } else if (i === days.length - 1) {
        continue;
      } else {
        break;
      }
    }
    const currentRange =
      current > 0
        ? `${formatShortDate(currStart)} – ${formatShortDate(currEnd)}`
        : "No active streak";

    // Total stars & language breakdown
    let totalStars = 0;
    const langSizes = new Map();
    for (const repo of u.repositories.nodes) {
      totalStars += repo.stargazerCount || 0;
      for (const edge of repo.languages?.edges || []) {
        const name = edge.node.name;
        langSizes.set(name, (langSizes.get(name) || 0) + edge.size);
      }
    }
    const topLangsRaw = [...langSizes.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);
    const totalLangBytes = topLangsRaw.reduce((s, [, v]) => s + v, 0) || 1;
    const languages = topLangsRaw.map(([name, size]) => ({
      name,
      percent: Number(((size / totalLangBytes) * 100).toFixed(1)),
    }));

    // Pinned projects if available
    let projects = baseStats.projects;
    const pinned = u.pinnedItems?.nodes || [];
    if (pinned.length >= 2) {
      projects = pinned.slice(0, 4).map((p) => ({
        name: p.name,
        description: p.description || "GitHub repository by nouman-io.",
        language: p.primaryLanguage?.name || "Code",
        tags: (p.repositoryTopics?.nodes || [])
          .map((t) => t.topic.name)
          .slice(0, 3),
        url: p.url,
      }));
    }

    const totalCommits =
      (cc.totalCommitContributions || 0) +
      (cc.restrictedContributionsCount || 0);

    return {
      ...baseStats,
      stats: {
        commits: totalCommits || cal.totalContributions,
        prs: cc.totalPullRequestContributions || 0,
        issues: cc.totalIssueContributions || 0,
        stars: totalStars,
        repos: u.repositories.totalCount || 0,
      },
      languages: languages.length ? languages : baseStats.languages,
      streak: {
        total: cal.totalContributions,
        current,
        currentRange,
        longest,
        longestRange: longestRange || "Last 365 days",
      },
      projects,
      calendar: cal.weeks.map((w) =>
        w.contributionDays.map((d) => {
          const map = {
            NONE: 0,
            FIRST_QUARTILE: 1,
            SECOND_QUARTILE: 2,
            THIRD_QUARTILE: 3,
            FOURTH_QUARTILE: 4,
          };
          return {
            date: d.date,
            count: d.contributionCount,
            level: map[d.contributionLevel] ?? 0,
          };
        })
      ),
    };
  } catch (err) {
    console.warn("Live GitHub fetch failed, using cached stats.json:", err.message);
    return null;
  }
}

function formatShortDate(iso) {
  if (!iso) return "";
  const d = new Date(iso + "T00:00:00Z");
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

// Generate deterministic 52-week heatmap fallback when offline
function buildFallbackCalendar(totalTarget) {
  const rand = mulberry32(20261223);
  const weeks = [];
  const today = new Date("2026-12-23T00:00:00Z");
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - 52 * 7 + 1);

  for (let w = 0; w < 52; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      const dt = new Date(start);
      dt.setUTCDate(dt.getUTCDate() + w * 7 + d);
      const wave = 0.5 + 0.5 * Math.sin((w / 52) * Math.PI * 3.5 + 0.4);
      const r = rand();
      let level = 0;
      if (r < 0.25 + 0.42 * wave) {
        if (r < 0.08 * wave + 0.04) level = 4;
        else if (r < 0.20 * wave + 0.08) level = 3;
        else if (r < 0.36 * wave + 0.14) level = 2;
        else level = 1;
      }
      // Keep the most recent 7 days active
      if (w === 51 && d >= 0) level = Math.max(level, (d % 3) + 1);
      days.push({
        date: dt.toISOString().slice(0, 10),
        count: level * 2,
        level,
      });
    }
    weeks.push(days);
  }
  return weeks;
}

// ---------------------------------------------------------------------------
// Shared SVG Chrome
// ---------------------------------------------------------------------------
function svgWrap(w, h, theme, styles, body, title = "Card") {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}">
  <title>${esc(title)}</title>
  <defs>
    <filter id="redGlow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur stdDeviation="2.2" result="blur"/>
      <feMerge>
        <feMergeNode in="blur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
    <style>
      text { font-family: ${FONT}; }
      ${styles}
    </style>
  </defs>
  <rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" rx="10" fill="${theme.bg}" stroke="${theme.border}" stroke-width="1"/>
  ${body}
</svg>`;
}

function sectionHeader(x, y, label, cmd, theme, width) {
  return `
  <rect x="${x}" y="${y - 9}" width="9" height="9" rx="1.8" fill="${theme.accent}"/>
  <text x="${x + 17}" y="${y}" font-size="14" font-weight="700" fill="${theme.text}">${esc(label)}</text>
  ${
    cmd
      ? `<text x="${x + 17 + label.length * 9 + 14}" y="${y}" font-size="12" fill="${theme.muted}">${esc(cmd)}</text>`
      : ""
  }
  <line x1="${x}" y1="${y + 14}" x2="${width - x}" y2="${y + 14}" stroke="${theme.border}" stroke-width="1"/>`;
}

// ---------------------------------------------------------------------------
// Smooth Red Tonal Ramp for HD Portrait Clarity
// ---------------------------------------------------------------------------
function portraitColor(v, themeName) {
  const stops =
    themeName === "dark"
      ? [
          [0.0, [36, 8, 10]],
          [0.2, [78, 13, 17]],
          [0.4, [132, 20, 24]],
          [0.6, [192, 32, 36]],
          [0.78, [238, 60, 58]],
          [0.92, [255, 118, 106]],
          [1.0, [255, 172, 160]],
        ]
      : [
          [0.0, [248, 214, 214]],
          [0.2, [242, 166, 166]],
          [0.4, [232, 112, 112]],
          [0.6, [214, 58, 58]],
          [0.78, [182, 28, 34]],
          [0.92, [136, 16, 26]],
          [1.0, [92, 10, 18]],
        ];
  const t = Math.max(0, Math.min(1, v / 100));
  for (let i = 0; i < stops.length - 1; i++) {
    const [t0, c0] = stops[i];
    const [t1, c1] = stops[i + 1];
    if (t <= t1) {
      const f = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
      const r = Math.round(c0[0] + (c1[0] - c0[0]) * f);
      const g = Math.round(c0[1] + (c1[1] - c0[1]) * f);
      const b = Math.round(c0[2] + (c1[2] - c0[2]) * f);
      return `rgb(${r},${g},${b})`;
    }
  }
  const last = stops[stops.length - 1][1];
  return `rgb(${last[0]},${last[1]},${last[2]})`;
}

// ---------------------------------------------------------------------------
// 1. HERO CARD (HD Pixel-Mosaic Portrait w/ 1s Radial Spread + Dot-Matrix Name)
// ---------------------------------------------------------------------------
function renderHero(data, themeName) {
  const t = THEMES[themeName];
  const W = 960;
  const H = 310;
  const rand = mulberry32(42);

  // Portrait left side: auto-fitted & centered inside 274x274 frame (20,18)
  const pCols = portraitData.cols;
  const pRows = portraitData.rows;
  const frameX = 20;
  const frameY = 18;
  const frameSize = 274;
  const innerPad = 8;
  const pGap = 0.85;
  const pCell = (frameSize - innerPad * 2 - (pCols - 1) * pGap) / pCols;
  const step = pCell + pGap;
  const gridW = pCols * pCell + (pCols - 1) * pGap;
  const gridH = pRows * pCell + (pRows - 1) * pGap;
  const pStartX = frameX + (frameSize - gridW) / 2;
  const pStartY = frameY + (frameSize - gridH) / 2;
  const centerX = frameX + frameSize / 2;
  const centerY = frameY + frameSize / 2;

  // Group non-empty portrait cells into 12 radial rings for smooth 1s center-outward spread
  const numRings = 12;
  const ringBuckets = Array.from({ length: numRings }, () => "");
  const maxDist = Math.hypot(pCols / 2, pRows / 2);

  for (let r = 0; r < pRows; r++) {
    for (let c = 0; c < pCols; c++) {
      const v = portraitData.matrix[r][c];
      if (v <= 0) continue;
      const x = (pStartX + c * step).toFixed(2);
      const y = (pStartY + r * step).toFixed(2);
      const color = portraitColor(v, themeName);
      const dist = Math.hypot(c - (pCols - 1) / 2, r - (pRows - 1) * 0.44);
      const ring = Math.min(numRings - 1, Math.floor((dist / maxDist) * numRings));
      ringBuckets[ring] += `<rect x="${x}" y="${y}" width="${pCell.toFixed(2)}" height="${pCell.toFixed(2)}" rx="0.9" fill="${color}"/>`;
    }
  }

  let portraitRingsSvg = "";
  for (let k = 0; k < numRings; k++) {
    if (!ringBuckets[k]) continue;
    portraitRingsSvg += `<g class="pring pr${k}">${ringBuckets[k]}</g>`;
  }

  // Dot-matrix word "NOUMAN" on right side
  const word = (data.displayWord || "NOUMAN").toUpperCase();
  const cell = 13;
  const gap = 3;
  const letterCols = 5;
  const letterGap = 13;
  const wordStartX = 326;
  const wordStartY = 66;

  let nameRects = "";
  let ambientRects = "";

  for (let i = 0; i < 6; i++) {
    const lx = wordStartX + i * (letterCols * (cell + gap) + letterGap);
    const glyph = PIXEL_FONT[word[i]] || PIXEL_FONT.N;
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 5; c++) {
        const px = lx + c * (cell + gap);
        const py = wordStartY + r * (cell + gap);
        if (glyph[r][c] === "1") {
          const w = Math.floor(((i * 0.14 + (c + r) * 0.03 + rand() * 0.3)) * 10);
          const hot = rand() > 0.65;
          const color = hot ? t.accentBright : t.accent;
          nameRects += `<rect class="ncell nw${Math.min(9, w)}" x="${px}" y="${py}" width="${cell}" height="${cell}" rx="2.4" fill="${color}" ${hot && themeName === "dark" ? 'filter="url(#redGlow)"' : ""}/>`;
        } else {
          ambientRects += `<rect x="${px}" y="${py}" width="${cell}" height="${cell}" rx="2.4" fill="${t.empty}" opacity="0.65"/>`;
        }
      }
    }
  }

  // 1-second delay, then radial spread outward ring-by-ring, hold crystal clear, loop cleanly
  let waveCss = "";
  for (let k = 0; k < numRings; k++) {
    // 1.00s base delay + 0.055s stagger per ring
    const delay = (1.0 + k * 0.055).toFixed(3);
    waveCss += `.pr${k}{animation:pSpread 11s ${delay}s infinite cubic-bezier(0.22, 1, 0.36, 1) both;}`;
  }
  for (let i = 0; i < 10; i++) {
    waveCss += `.nw${i}{animation:nBuild 11s ${(0.8 + i * 0.09).toFixed(2)}s infinite ease-in-out both;}`;
  }

  const styles = `
    .pring {
      transform-origin: ${centerX.toFixed(1)}px ${centerY.toFixed(1)}px;
    }
    @keyframes pSpread {
      0% { opacity: 0; transform: scale(0.15); }
      11% { opacity: 1; transform: scale(1.025); }
      15% { opacity: 1; transform: scale(1); }
      84% { opacity: 1; transform: scale(1); }
      92% { opacity: 0; transform: scale(0.25); }
      100% { opacity: 0; transform: scale(0.15); }
    }
    @keyframes nBuild {
      0% { opacity: 0.10; }
      12% { opacity: 1; }
      82% { opacity: 1; }
      92% { opacity: 0.10; }
      100% { opacity: 0.10; }
    }
    @keyframes fadeUp {
      0%, 6% { opacity: 0; transform: translateY(4px); }
      18%, 84% { opacity: 1; transform: translateY(0); }
      94%, 100% { opacity: 0.25; transform: translateY(0); }
    }
    @keyframes blink {
      0%, 49% { opacity: 1; }
      50%, 100% { opacity: 0; }
    }
    .subtitle { animation: fadeUp 11s infinite ease-out; }
    .cursor { animation: blink 1.1s infinite; }
    ${waveCss}
  `;

  const body = `
  <!-- Subtle background square grid pattern inside portrait frame -->
  <defs>
    <pattern id="pGrid" x="${pStartX.toFixed(2)}" y="${pStartY.toFixed(2)}" width="${step.toFixed(2)}" height="${step.toFixed(2)}" patternUnits="userSpaceOnUse">
      <rect x="0" y="0" width="${pCell.toFixed(2)}" height="${pCell.toFixed(2)}" rx="0.9" fill="${t.empty}" opacity="0.55"/>
    </pattern>
  </defs>

  <!-- Left Portrait Frame -->
  <rect x="${frameX}" y="${frameY}" width="${frameSize}" height="${frameSize}" rx="8" fill="${t.panelBg}" stroke="${t.border}" stroke-width="1"/>
  <rect x="${pStartX.toFixed(2)}" y="${pStartY.toFixed(2)}" width="${gridW.toFixed(2)}" height="${gridH.toFixed(2)}" fill="url(#pGrid)"/>
  ${portraitRingsSvg}

  <!-- Right Name Matrix & Bio -->
  ${ambientRects}
  ${nameRects}

  <g class="subtitle">
    <text x="${wordStartX}" y="218" font-size="16" font-weight="600" fill="${t.text}">${esc(data.tagline)}</text>
    <rect x="${wordStartX}" y="236" width="8" height="8" rx="1.5" fill="${t.accent}"/>
    <text x="${wordStartX + 16}" y="244" font-size="13" fill="${t.muted}">${esc(data.location)}  ·  github.com/${esc(data.username)}  ·  AI · Deep Learning · Full-Stack</text>
    <rect x="${wordStartX}" y="266" width="602" height="1" fill="${t.border}"/>
    <text x="${wordStartX}" y="286" font-size="11.5" fill="${t.dim}">$ ./build-profile.sh --mode=${themeName} --squares=true</text>
    <rect class="cursor" x="${wordStartX + 356}" y="276" width="7" height="12" fill="${t.accent}"/>
  </g>
  `;

  return svgWrap(W, H, t, styles, body, `${data.name} GitHub Profile Hero`);
}

// ---------------------------------------------------------------------------
// 2. ABOUT CARD (git log --graph)
// ---------------------------------------------------------------------------
function renderAbout(data, themeName) {
  const t = THEMES[themeName];
  const W = 960;
  const H = 268;

  const commits = [
    {
      sha: "7a4f91c",
      head: true,
      msg: "shipping AI architectures & clean full-stack web apps",
      when: "today",
    },
    {
      sha: "c3e2b08",
      msg: "exploring deep learning pipelines & high-performance UIs",
      when: "this week",
    },
    {
      sha: "91d4a72",
      msg: "launched think-space.dev & pakjobportal.vercel.app",
      when: "2026",
    },
    {
      sha: "5f81e3b",
      msg: "engineered backends with Python, Flask, C#, .NET & Supabase",
      when: "2025",
    },
    {
      sha: "2b07d44",
      msg: "crafted interactive frontend experiences in React & TypeScript",
      when: "2025",
    },
    {
      sha: "0d91a10",
      msg: "init: Software Engineer & AI Architect, Pakistan",
      when: "2024",
    },
  ];

  const startY = 82;
  const rowH = 30;
  const lineX = 42;

  let rows = `
    <line class="gline" x1="${lineX}" y1="${startY - 4}" x2="${lineX}" y2="${startY + (commits.length - 1) * rowH - 4}" stroke="${t.accent}" stroke-width="2" stroke-opacity="0.7"/>
  `;

  commits.forEach((c, i) => {
    const y = startY + i * rowH;
    const node = c.head
      ? `<rect x="${lineX - 5.5}" y="${y - 9.5}" width="11" height="11" rx="2" fill="${t.bg}" stroke="${t.accentBright}" stroke-width="2"/>
         <rect x="${lineX - 2.5}" y="${y - 6.5}" width="5" height="5" rx="0.8" fill="${t.accentBright}"/>`
      : `<rect x="${lineX - 4.5}" y="${y - 8.5}" width="9" height="9" rx="1.8" fill="${t.accent}"/>`;

    const headTag = c.head
      ? `<tspan fill="${t.accentBright}" font-weight="700"> (HEAD -&gt; main)</tspan>`
      : "";

    rows += `
    <g class="crow r${i}">
      ${node}
      <text x="64" y="${y}" font-size="13.5" fill="${t.text}">
        <tspan fill="${t.accent}" font-weight="700">${esc(c.sha)}</tspan>${headTag}
        <tspan fill="${t.text}">  ${esc(c.msg)}</tspan>
      </text>
      <text x="${W - 30}" y="${y}" font-size="12" fill="${t.muted}" text-anchor="end">${esc(c.when)}</text>
    </g>`;
  });

  const styles = `
    @keyframes rowIn {
      0%, 4% { opacity: 0; transform: translateX(-6px); }
      14%, 82% { opacity: 1; transform: translateX(0); }
      94%, 100% { opacity: 0.15; transform: translateX(0); }
    }
    .crow { animation: rowIn 9.5s infinite ease-out; }
    .r0 { animation-delay: 0.05s; }
    .r1 { animation-delay: 0.25s; }
    .r2 { animation-delay: 0.45s; }
    .r3 { animation-delay: 0.65s; }
    .r4 { animation-delay: 0.85s; }
    .r5 { animation-delay: 1.05s; }
  `;

  const body = `
    ${sectionHeader(28, 36, "about", "git log --graph", t, W)}
    ${rows}
  `;
  return svgWrap(W, H, t, styles, body, "About git log graph");
}

// ---------------------------------------------------------------------------
// 3. STACK CARD (ls ~/stack | wc -l  16)
// ---------------------------------------------------------------------------
const STACK_ITEMS = [
  { name: "TypeScript", code: "TS", bg: "#3178c6", fg: "#ffffff" },
  { name: "JavaScript", code: "JS", bg: "#f7df1e", fg: "#111111" },
  { name: "React", code: "⚛", bg: "#1a2836", fg: "#61dafb" },
  { name: "Python", code: "PY", bg: "#2b4b6f", fg: "#ffd43b" },
  { name: "C++", code: "C++", bg: "#00599c", fg: "#ffffff" },
  { name: "C#", code: "C#", bg: "#512bd4", fg: "#ffffff" },
  { name: ".NET", code: ".N", bg: "#3a1f8c", fg: "#e2dcff" },
  { name: "Flask", code: "FL", bg: "#22252b", fg: "#f0f3f6" },
  { name: "Supabase", code: "SB", bg: "#1c2d27", fg: "#3ecf8e" },
  { name: "Docker", code: "DK", bg: "#143552", fg: "#2496ed" },
  { name: "Linux", code: "LX", bg: "#242428", fg: "#f5c451" },
  { name: "Git", code: "GT", bg: "#2c1b18", fg: "#f05032" },
  { name: "Vercel", code: "▲", bg: "#18181b", fg: "#ffffff" },
  { name: "Tailwind", code: "TW", bg: "#152b36", fg: "#38bdf8" },
  { name: "NumPy", code: "NP", bg: "#1a2d45", fg: "#4dabcf" },
  { name: "Pandas", code: "PD", bg: "#1e1a3a", fg: "#e6c229" },
];

function renderStack(data, themeName) {
  const t = THEMES[themeName];
  const W = 960;
  const H = 268;
  const cols = 8;
  const tileW = 104;
  const tileH = 82;
  const gapX = 10;
  const gapY = 12;
  const startX = 28;
  const startY = 72;

  let tiles = "";
  STACK_ITEMS.forEach((item, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const x = startX + c * (tileW + gapX);
    const y = startY + r * (tileH + gapY);
    const iconBg = item.bg;
    const iconSize = 36;
    const ix = x + (tileW - iconSize) / 2;
    const iy = y + 14;
    const fsize = item.code.length >= 3 ? 13 : item.code.length === 1 ? 20 : 15;

    tiles += `
    <g class="stile s${i % 8}">
      <rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="8" fill="${t.tileBg}" stroke="${t.border}" stroke-width="1"/>
      <rect x="${ix}" y="${iy}" width="${iconSize}" height="${iconSize}" rx="7" fill="${iconBg}"/>
      <text x="${x + tileW / 2}" y="${iy + 24}" font-size="${fsize}" font-weight="800" fill="${item.fg}" text-anchor="middle">${esc(item.code)}</text>
      <text x="${x + tileW / 2}" y="${y + 68}" font-size="11.5" font-weight="600" fill="${t.text}" text-anchor="middle">${esc(item.name)}</text>
    </g>`;
  });

  let delayCss = "";
  for (let i = 0; i < 8; i++) {
    delayCss += `.s${i}{animation-delay:${(i * 0.08).toFixed(2)}s;}`;
  }

  const styles = `
    @keyframes tilePop {
      0%, 4% { opacity: 0.15; }
      16%, 80% { opacity: 1; }
      92%, 100% { opacity: 0.25; }
    }
    .stile { animation: tilePop 9s infinite ease-out; }
    ${delayCss}
  `;

  const body = `
    ${sectionHeader(28, 36, "stack", `ls ~/stack | wc -l  ${STACK_ITEMS.length}`, t, W)}
    ${tiles}
  `;
  return svgWrap(W, H, t, styles, body, "Tech Stack");
}

// ---------------------------------------------------------------------------
// 4. STATS & LANGUAGES SPLIT CARD (Stacked Bars + Waffle Grid)
// ---------------------------------------------------------------------------
function renderStatsAndLanguages(data, themeName) {
  const t = THEMES[themeName];
  const W = 960;
  const H = 264;
  const leftW = 470;
  const rightX = 490;
  const rightW = 470;

  // Left Panel: Stacked Square Bars
  const items = [
    { label: "commits", value: data.stats.commits },
    { label: "PRs", value: data.stats.prs },
    { label: "issues", value: data.stats.issues },
    { label: "stars", value: data.stats.stars },
    { label: "repos", value: data.stats.repos },
  ];
  const maxVal = Math.max(...items.map((x) => x.value), 1);
  const maxBlocks = 14;
  const barW = 54;
  const blockH = 7;
  const blockGap = 2.5;
  const baseLineY = 216;
  const barStartX = 44;
  const barStep = 82;

  let bars = "";
  items.forEach((item, i) => {
    const x = barStartX + i * barStep;
    // Scale gently using sqrt so smaller bars (PRs, issues, repos) stay readable just like the video
    const ratio = Math.sqrt(item.value / maxVal);
    const blocks = Math.max(2, Math.round(ratio * maxBlocks));
    for (let b = 0; b < blocks; b++) {
      const by = baseLineY - (b + 1) * (blockH + blockGap);
      const shadeIdx = Math.min(
        t.bars.length - 1,
        Math.floor((b / maxBlocks) * t.bars.length)
      );
      bars += `<rect class="bar b${i}" x="${x}" y="${by.toFixed(1)}" width="${barW}" height="${blockH}" rx="1.6" fill="${t.bars[shadeIdx]}" style="animation-delay:${(i * 0.14 + b * 0.04).toFixed(2)}s"/>`;
    }
    const topY = baseLineY - blocks * (blockH + blockGap) - 8;
    bars += `
      <text class="bnum" x="${x + barW / 2}" y="${topY.toFixed(1)}" font-size="14" font-weight="700" fill="${t.text}" text-anchor="middle">${item.value.toLocaleString()}</text>
      <text x="${x + barW / 2}" y="236" font-size="11.5" fill="${t.muted}" text-anchor="middle">${esc(item.label)}</text>
    `;
  });

  // Right Panel: 10x8 Waffle Grid (80 squares)
  const langs = data.languages.slice(0, 5);
  const wCols = 10;
  const wRows = 8;
  const totalCells = wCols * wRows;
  const wCell = 15;
  const wGap = 3.5;
  const wx0 = rightX + 28;
  const wy0 = 76;

  // Allocate 80 squares proportionally
  const cellColors = [];
  langs.forEach((l, idx) => {
    const count = Math.max(1, Math.round((l.percent / 100) * totalCells));
    for (let k = 0; k < count && cellColors.length < totalCells; k++) {
      cellColors.push(t.waffle[idx % t.waffle.length]);
    }
  });
  while (cellColors.length < totalCells) {
    cellColors.push(t.empty);
  }

  let waffle = "";
  for (let r = 0; r < wRows; r++) {
    for (let c = 0; c < wCols; c++) {
      const idx = r * wCols + c;
      const x = wx0 + c * (wCell + wGap);
      const y = wy0 + r * (wCell + wGap);
      const color = cellColors[idx];
      waffle += `<rect class="wf" x="${x}" y="${y}" width="${wCell}" height="${wCell}" rx="2.5" fill="${color}" style="animation-delay:${((r + c) * 0.05).toFixed(2)}s"/>`;
    }
  }

  let legend = "";
  langs.forEach((l, idx) => {
    const ly = 92 + idx * 28;
    const lx = rightX + 232;
    legend += `
      <rect x="${lx}" y="${ly - 9}" width="10" height="10" rx="2" fill="${t.waffle[idx % t.waffle.length]}"/>
      <text x="${lx + 18}" y="${ly}" font-size="13" fill="${t.text}">${esc(l.name)}</text>
      <text x="${rightX + rightW - 26}" y="${ly}" font-size="12.5" fill="${t.muted}" text-anchor="end">${l.percent.toFixed(1)}%</text>
    `;
  });

  const styles = `
    @keyframes barUp {
      0%, 6% { opacity: 0.08; }
      18%, 78% { opacity: 1; }
      92%, 100% { opacity: 0.1; }
    }
    @keyframes wfIn {
      0%, 5% { opacity: 0.12; }
      16%, 78% { opacity: 1; }
      92%, 100% { opacity: 0.14; }
    }
    .bar { animation: barUp 9s infinite ease-out; }
    .wf { animation: wfIn 9s infinite ease-out; }
    .bnum { animation: barUp 9s infinite ease-out; }
  `;

  // Custom dual-frame SVG (transparent outer gap so GitHub shows two clean side-by-side cards!)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="GitHub Stats and Languages">
  <title>GitHub Stats and Languages</title>
  <defs>
    <style>
      text { font-family: ${FONT}; }
      ${styles}
    </style>
  </defs>
  <!-- Left Card: Stats -->
  <rect x="0.5" y="0.5" width="${leftW - 1}" height="${H - 1}" rx="10" fill="${t.bg}" stroke="${t.border}" stroke-width="1"/>
  ${sectionHeader(24, 36, "stats", "", t, leftW)}
  ${bars}

  <!-- Right Card: Languages -->
  <rect x="${rightX + 0.5}" y="0.5" width="${rightW - 1}" height="${H - 1}" rx="10" fill="${t.bg}" stroke="${t.border}" stroke-width="1"/>
  <rect x="${rightX + 24}" y="27" width="9" height="9" rx="1.8" fill="${t.accent}"/>
  <text x="${rightX + 41}" y="36" font-size="14" font-weight="700" fill="${t.text}">languages</text>
  <line x1="${rightX + 24}" y1="50" x2="${rightX + rightW - 24}" y2="50" stroke="${t.border}" stroke-width="1"/>
  ${waffle}
  ${legend}
</svg>`;
}

// ---------------------------------------------------------------------------
// 5. STREAK CARD (52-Week Heatmap + Sweeping Glow + Right Metrics)
// ---------------------------------------------------------------------------
function renderStreak(data, themeName) {
  const t = THEMES[themeName];
  const W = 960;
  const H = 222;

  const weeks = data.calendar || buildFallbackCalendar(data.streak.total);
  const numWeeks = Math.min(52, weeks.length);
  const cell = 11;
  const gap = 2.6;
  const gx0 = 62;
  const gy0 = 86;

  // Month labels
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  let monthLabels = "";
  months.forEach((m, i) => {
    const x = gx0 + Math.round((i * numWeeks) / 12) * (cell + gap);
    monthLabels += `<text x="${x}" y="${gy0 - 10}" font-size="11" fill="${t.muted}">${m}</text>`;
  });

  const dayLabels = `
    <text x="${gx0 - 10}" y="${gy0 + 1 * (cell + gap) + 9}" font-size="10.5" fill="${t.muted}" text-anchor="end">Mon</text>
    <text x="${gx0 - 10}" y="${gy0 + 3 * (cell + gap) + 9}" font-size="10.5" fill="${t.muted}" text-anchor="end">Wed</text>
    <text x="${gx0 - 10}" y="${gy0 + 5 * (cell + gap) + 9}" font-size="10.5" fill="${t.muted}" text-anchor="end">Fri</text>
  `;

  let cells = "";
  for (let w = 0; w < numWeeks; w++) {
    const days = weeks[w] || [];
    for (let d = 0; d < 7; d++) {
      const level = days[d]?.level ?? 0;
      const x = (gx0 + w * (cell + gap)).toFixed(1);
      const y = (gy0 + d * (cell + gap)).toFixed(1);
      const color = t.heat[Math.min(4, Math.max(0, level))];
      cells += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2" fill="${color}"/>`;
    }
  }

  // Sweeping highlight block (exact nod to video 00:09–00:10!)
  const sweepW = 6 * (cell + gap);
  const sweepH = 7 * (cell + gap) - gap;

  const sideX = 788;
  const sideStats = `
    <line x1="${sideX - 18}" y1="68" x2="${sideX - 18}" y2="194" stroke="${t.border}" stroke-width="1"/>
    <text x="${sideX}" y="90" font-size="24" font-weight="800" fill="${t.accentBright}">${data.streak.total.toLocaleString()}</text>
    <text x="${sideX}" y="106" font-size="10.5" fill="${t.muted}">contributions this year</text>

    <text x="${sideX}" y="138" font-size="18" font-weight="700" fill="${t.text}">${data.streak.current} days</text>
    <text x="${sideX}" y="153" font-size="10.5" fill="${t.muted}">current · ${esc(data.streak.currentRange)}</text>

    <text x="${sideX}" y="182" font-size="18" font-weight="700" fill="${t.text}">${data.streak.longest} days</text>
    <text x="${sideX}" y="197" font-size="10.5" fill="${t.muted}">longest · ${esc(data.streak.longestRange)}</text>
  `;

  const styles = `
    @keyframes sweep {
      0% { transform: translateX(0px); opacity: 0; }
      10% { opacity: 0.7; }
      85% { opacity: 0.7; }
      100% { transform: translateX(${((numWeeks - 6) * (cell + gap)).toFixed(0)}px); opacity: 0; }
    }
    .sweeper { animation: sweep 7s linear infinite; }
  `;

  const body = `
    ${sectionHeader(28, 36, "streak", "52 weeks · auto-updated daily", t, W)}
    ${monthLabels}
    ${dayLabels}
    ${cells}
    <rect class="sweeper" x="${gx0}" y="${gy0 - 2}" width="${sweepW.toFixed(1)}" height="${(sweepH + 4).toFixed(1)}" rx="3" fill="${t.accent}" fill-opacity="0.14" stroke="${t.accentBright}" stroke-width="1.2"/>
    ${sideStats}
  `;

  return svgWrap(W, H, t, styles, body, "Contribution Streak Heatmap");
}

// ---------------------------------------------------------------------------
// 6. PROJECTS CARD (gh repo list --pinned, 2x2 grid)
// ---------------------------------------------------------------------------
function renderProjects(data, themeName) {
  const t = THEMES[themeName];
  const W = 960;
  const H = 292;
  const cardW = 446;
  const cardH = 98;
  const gapX = 16;
  const gapY = 14;
  const startX = 28;
  const startY = 70;
  const rand = mulberry32(99);

  function wrapLines(text, maxChars = 54) {
    const words = String(text).split(/\s+/);
    const lines = [];
    let cur = "";
    for (const w of words) {
      if ((cur + " " + w).trim().length <= maxChars) {
        cur = (cur + " " + w).trim();
      } else {
        if (cur) lines.push(cur);
        cur = w;
      }
    }
    if (cur) lines.push(cur);
    return lines.slice(0, 2);
  }

  let cards = "";
  data.projects.slice(0, 4).forEach((p, i) => {
    const c = i % 2;
    const r = Math.floor(i / 2);
    const x = startX + c * (cardW + gapX);
    const y = startY + r * (cardH + gapY);

    // Tiny decorative contribution sparkline squares top-right of each card
    let spark = "";
    for (let s = 0; s < 5; s++) {
      const lv = Math.floor(rand() * 4) + 1;
      spark += `<rect x="${x + cardW - 60 + s * 9}" y="${y + 16}" width="7" height="7" rx="1.2" fill="${t.heat[lv]}"/>`;
    }

    const lines = wrapLines(p.description, 56);
    const descSvg = lines
      .map(
        (ln, li) =>
          `<text x="${x + 18}" y="${y + 49 + li * 16}" font-size="11.5" fill="${t.muted}">${esc(ln)}</text>`
      )
      .join("");

    const tagStr = (p.tags || []).slice(0, 3).join("  ");

    cards += `
    <g class="pcard pc${i}">
      <rect x="${x}" y="${y}" width="${cardW}" height="${cardH}" rx="8" fill="${t.tileBg}" stroke="${t.border}" stroke-width="1"/>
      <rect x="${x + 18}" y="${y + 16}" width="9" height="11" rx="1.5" fill="none" stroke="${t.muted}" stroke-width="1.3"/>
      <text x="${x + 34}" y="${y + 26}" font-size="14" font-weight="700" fill="${t.accentBright}">${esc(p.name)}</text>
      <rect x="${x + 34 + p.name.length * 8.6 + 12}" y="${y + 13}" width="46" height="16" rx="8" fill="${t.badgeBg}" stroke="${t.border}" stroke-width="1"/>
      <text x="${x + 34 + p.name.length * 8.6 + 35}" y="${y + 24.5}" font-size="9.5" fill="${t.badgeText}" text-anchor="middle">Public</text>
      ${spark}
      ${descSvg}
      <circle cx="${x + 22}" cy="${y + 82}" r="4" fill="${t.accent}"/>
      <text x="${x + 32}" y="${y + 86}" font-size="11" font-weight="600" fill="${t.text}">${esc(p.language)}</text>
      <text x="${x + 32 + p.language.length * 7 + 16}" y="${y + 86}" font-size="10.5" fill="${t.dim}">${esc(tagStr)}</text>
    </g>`;
  });

  const styles = `
    @keyframes pIn {
      0%, 4% { opacity: 0.2; }
      16%, 82% { opacity: 1; }
      94%, 100% { opacity: 0.3; }
    }
    .pcard { animation: pIn 9s infinite ease-out; }
    .pc0 { animation-delay: 0.05s; }
    .pc1 { animation-delay: 0.22s; }
    .pc2 { animation-delay: 0.38s; }
    .pc3 { animation-delay: 0.55s; }
  `;

  const body = `
    ${sectionHeader(28, 36, "projects", "gh repo list --pinned", t, W)}
    ${cards}
  `;
  return svgWrap(W, H, t, styles, body, "Pinned Projects");
}

// ---------------------------------------------------------------------------
// 7. CLICKABLE SOCIAL BUTTON SVGs
// ---------------------------------------------------------------------------
function renderLinkButton(label, glyph, themeName) {
  const t = THEMES[themeName];
  const W = 228;
  const H = 48;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
  <title>${esc(label)}</title>
  <style>text { font-family: ${FONT}; }</style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="8" fill="${t.bg}" stroke="${t.border}" stroke-width="1"/>
  <rect x="52" y="15" width="18" height="18" rx="4" fill="${t.accent}" fill-opacity="0.16" stroke="${t.accent}" stroke-width="1.2"/>
  <text x="61" y="28" font-size="11" font-weight="700" fill="${t.accentBright}" text-anchor="middle">${esc(glyph)}</text>
  <text x="84" y="29" font-size="13.5" font-weight="700" fill="${t.text}">${esc(label)}</text>
</svg>`;
}

// ---------------------------------------------------------------------------
// 8. FOOTER TERMINAL CARD ($ git push origin main)
// ---------------------------------------------------------------------------
function renderFooter(data, themeName) {
  const t = THEMES[themeName];
  const W = 960;
  const H = 96;
  const total = data.streak.total || 420;
  const numSq = 56;
  const sqW = 13.5;
  const gap = 2.6;
  const x0 = 28;
  const y0 = 66;

  let squares = "";
  for (let i = 0; i < numSq; i++) {
    const shade = t.bars[Math.min(t.bars.length - 1, Math.floor((i / numSq) * t.bars.length))];
    const delay = (i * 0.06).toFixed(2);
    squares += `<rect class="fsq" x="${(x0 + i * (sqW + gap)).toFixed(1)}" y="${y0}" width="${sqW}" height="10" rx="2" fill="${shade}" style="animation-delay:${delay}s"/>`;
  }

  const styles = `
    @keyframes sqFill {
      0%, 4% { opacity: 0.14; }
      14%, 76% { opacity: 1; }
      90%, 100% { opacity: 0.14; }
    }
    .fsq { animation: sqFill 7s infinite ease-out; }
  `;

  const body = `
    <text x="28" y="34" font-size="13.5" font-weight="700" fill="${t.accentBright}">$</text>
    <text x="44" y="34" font-size="13.5" font-weight="700" fill="${t.text}">git push origin main</text>
    <text x="28" y="54" font-size="11.5" fill="${t.muted}">Writing objects: 100% (${total}/${total}), done.</text>
    <text x="${W - 28}" y="54" font-size="11.5" fill="${t.dim}" text-anchor="end">Everything up-to-date</text>
    ${squares}
  `;

  return svgWrap(W, H, t, styles, body, "Terminal Footer");
}

// ---------------------------------------------------------------------------
// Run Generator
// ---------------------------------------------------------------------------
async function main() {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || "";
  const live = await fetchLiveStats(baseStats.username, token);
  const data = live || baseStats;

  if (live) {
    fs.writeFileSync(
      path.join(DATA_DIR, "stats.json"),
      JSON.stringify(live, null, 2) + "\n"
    );
    console.log("Updated data/stats.json with live GitHub GraphQL stats.");
  } else {
    console.log("Generated cards using cached data/stats.json.");
  }

  const links = [
    { id: "github", label: "GitHub", glyph: "GH" },
    { id: "linkedin", label: "LinkedIn", glyph: "IN" },
    { id: "portfolio", label: "Portfolio", glyph: "PF" },
    { id: "email", label: "Email", glyph: "@" },
  ];

  for (const theme of ["dark", "light"]) {
    fs.writeFileSync(path.join(OUT_DIR, `hero-${theme}.svg`), renderHero(data, theme));
    fs.writeFileSync(path.join(OUT_DIR, `about-${theme}.svg`), renderAbout(data, theme));
    fs.writeFileSync(path.join(OUT_DIR, `stack-${theme}.svg`), renderStack(data, theme));
    fs.writeFileSync(
      path.join(OUT_DIR, `stats-${theme}.svg`),
      renderStatsAndLanguages(data, theme)
    );
    fs.writeFileSync(path.join(OUT_DIR, `streak-${theme}.svg`), renderStreak(data, theme));
    fs.writeFileSync(path.join(OUT_DIR, `projects-${theme}.svg`), renderProjects(data, theme));
    fs.writeFileSync(path.join(OUT_DIR, `footer-${theme}.svg`), renderFooter(data, theme));

    for (const l of links) {
      fs.writeFileSync(
        path.join(OUT_DIR, `link-${l.id}-${theme}.svg`),
        renderLinkButton(l.label, l.glyph, theme)
      );
    }
  }

  console.log(`Generated ${fs.readdirSync(OUT_DIR).length} SVG cards in assets/cards/`);
}

main();
