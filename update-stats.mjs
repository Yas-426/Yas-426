// Actualiza la sección "Datos en vivo" del README con datos reales de la API de GitHub.
// Requiere Node 18+ (fetch integrado). No tiene dependencias.

import { readFile, writeFile } from "node:fs/promises";

const USER = process.env.GH_USER || "Yas-426";
const TOKEN = process.env.GITHUB_TOKEN;
const README = process.env.README_PATH || "README.md";

if (!TOKEN) {
  console.error("Falta GITHUB_TOKEN.");
  process.exit(1);
}

const now = new Date();
const year = now.getUTCFullYear();
const headers = {
  Authorization: `Bearer ${TOKEN}`,
  "User-Agent": "profile-stats-updater",
  Accept: "application/vnd.github+json",
};

async function graphql(query, variables) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers,
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) {
    throw new Error(`GraphQL: ${JSON.stringify(json.errors || json)}`);
  }
  return json.data;
}

async function recentEvents() {
  const res = await fetch(
    `https://api.github.com/users/${USER}/events/public?per_page=30`,
    { headers }
  );
  if (!res.ok) return [];
  const events = await res.json();
  const lines = [];
  for (const e of events) {
    let text = null;
    if (e.type === "PushEvent") text = "Push en";
    else if (e.type === "PullRequestEvent") text = "Pull request en";
    else if (e.type === "IssuesEvent") text = "Issue en";
    else if (e.type === "ReleaseEvent") text = "Release en";
    else if (e.type === "CreateEvent" && e.payload?.ref_type === "repository")
      text = "Repositorio creado:";
    if (!text) continue;
    const day = e.created_at.slice(0, 10);
    lines.push(`${day} &middot; ${text} <a href="https://github.com/${e.repo.name}">${e.repo.name}</a>`);
    if (lines.length === 5) break;
  }
  return lines;
}

const data = await graphql(
  `query ($login: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $login) {
      followers { totalCount }
      repositories(privacy: PUBLIC, ownerAffiliations: OWNER) { totalCount }
      contributionsCollection(from: $from, to: $to) {
        totalCommitContributions
        contributionCalendar { totalContributions }
      }
    }
  }`,
  {
    login: USER,
    from: `${year}-01-01T00:00:00Z`,
    to: now.toISOString(),
  }
);

const u = data.user;
const commits = u.contributionsCollection.totalCommitContributions;
const contributions = u.contributionsCollection.contributionCalendar.totalContributions;
const followers = u.followers.totalCount;
const repos = u.repositories.totalCount;
const events = await recentEvents();

const badge = (label, value) =>
  `<img src="https://img.shields.io/badge/${encodeURIComponent(label).replace(/-/g, "--")}-${encodeURIComponent(String(value))}-3B82F6?style=flat-square&labelColor=161B22" alt="${label}: ${value}">`;

const block = [
  `<p align="center">`,
  `  ${badge(`Commits ${year}`, commits)}`,
  `  ${badge(`Contribuciones ${year}`, contributions)}`,
  `  ${badge("Repositorios públicos", repos)}`,
  `  ${badge("Seguidores", followers)}`,
  `</p>`,
  ``,
  `<p align="center"><sub>Los commits cuentan solo commits en la rama principal de repositorios; las contribuciones incluyen además pull requests, issues y revisiones.</sub></p>`,
  ``,
  events.length
    ? `<p align="center"><b>Actividad reciente</b><br>${events.join("<br>")}</p>`
    : `<p align="center"><i>Sin actividad pública reciente.</i></p>`,
  ``,
  `<p align="center"><sub>Actualizado el ${now.toISOString().slice(0, 10)} (UTC)</sub></p>`,
].join("\n");

const start = "<!--STATS:START-->";
const end = "<!--STATS:END-->";
const readme = await readFile(README, "utf8");
const i = readme.indexOf(start);
const j = readme.indexOf(end);
if (i === -1 || j === -1 || j < i) {
  console.error("No se encontraron los marcadores STATS en el README.");
  process.exit(1);
}
const updated = readme.slice(0, i + start.length) + "\n" + block + "\n" + readme.slice(j);
await writeFile(README, updated);
console.log("README actualizado.");
