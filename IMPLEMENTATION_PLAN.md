# Mela Transit / YeneRoute — Implementation Plan

**Status:** Planning document (no code implemented)
**Audience:** Product, engineering, data collection, and operations contributors
**Scope:** Addis Ababa landmark-based transit routing, MVP through community/real-time layer and sustainability

---

## 1. Executive Summary

Mela Transit (working name; alternative: YeneRoute) is a mobile-first Progressive Web App that helps people navigate Addis Ababa's informal but highly structured transit system. Instead of formal stop names and timetables, it models the city as a graph of **landmarks/teras** connected by **transit lines** (minibus, Higer, Anbessa/Sheger bus, AALRT light rail).

The app answers three questions:

1. **Where do I stand?** — exact boarding landmark and conductor call (`weeyala`).
2. **What do I pay?** — standard fare in ETB with change guidance.
3. **How do I get there with the fewest painful transfers?** — ranked 1–3 hop routes with time and queue context.

**Primary success criterion for MVP:** a newcomer can travel CMC → Sidist Kilo, or a commuter can find Bole → Mexico → Jemo as a peak-hour alternative, using only the app.

---

## 2. Product Definition

### 2.1 Problem Statement

Addis transit knowledge is social, not published. Riders rely on knowing:

- which **tera** / roundabout / landmark to wait at,
- which intermediate landmark to shout to the conductor (e.g. *Mexico*, *Stadium*, *Megenagna*),
- where to cross a roundabout to switch lines,
- the accepted fare bracket so they are not overcharged.

Existing map apps fail because they assume fixed stops, stable routes, and timetables. Mela Transit treats landmarks, not stops, as first-class objects.

### 2.2 Target Users

| Persona | Need | Example |
|---|---|---|
| **Tigist — newcomer/student** | Learn the unwritten rules quickly | CMC → Sidist Kilo via Megenagna, Arat Kilo line, then final switch |
| **Dawit — peak-hour commuter** | Avoid a 1-hour queue at Bole Medhanialem | Bole → Mexico → Jemo multi-hop alternative at 17:30 |
| **Tourist / expat** | Use transit instead of 800 ETB cab rides | Get to Entoto Park or Mercato; know standard fare |

### 2.3 Non-Goals (MVP)

- Real-time GPS tracking of individual minibuses.
- Ticketing, payments, or driver accounts.
- Guaranteed timetables (informal transit has none).
- Coverage outside Addis Ababa.
- Formal street-address routing.

---

## 3. Core User Journey

### 3.1 Happy Path

1. **Search**
   - User opens the mobile PWA.
   - Types `Start: Bole Brass` and `Destination: Piassa (Giorgis)`.
   - Autocomplete prioritizes landmarks, roundabouts, and popular teras over formal street names.
   - Bilingual labels shown side-by-side where helpful, e.g. `Piassa / ፒያሳ`.

2. **Route Options**
   - Engine returns 2–3 ranked options:
     - **Option 1 — Fastest / least transfers:** walk 3 min to Bole Medhanialem → minibus to Mexico (15 ETB) → transfer to minibus to Piassa (15 ETB). Total ~30 ETB, ~40 min.
     - **Option 2 — Cheapest:** walk 6 min to Sheger stop → Bus #42 direct to Piassa (10 ETB). Total 10 ETB, ~55 min.
   - Each card shows: total fare, total time, number of transfers, modes, and a `Report outdated route` action.

3. **Step-by-Step Navigation**
   - Exact boarding instructions: *“Stand in front of Edna Mall, look for conductors calling ‘Mexico, Mexico.’”*
   - Crowdsourced queue meter: *“Moderate queue reported 15 mins ago.”*
   - **Weeyala Card:** large-text destination in Amharic (e.g. `ፒያሳ`) plus a read-aloud button using browser speech synthesis where Amharic voice support exists; fallback is text + pronunciation guide.
   - Offline availability: once searched, the route is cached for underground / low-data viewing.

4. **Post-Trip Crowdsourcing**
   - One-tap prompt:
     - `Did the fare match 15 ETB?` → Yes / No / Different amount
     - `How long did you wait?` → <5 / 5–15 / 15–30 / 30+ min
   - Optional queue status contribution at major hubs.

---

## 4. Functional Requirements

### 4.1 Phase 1 — MVP

| ID | Requirement | Acceptance Criteria |
|---|---|---|
| F1 | Landmark-based search | 300–500 seeded nodes; autocomplete matches English and Amharic aliases; rank major hubs first. |
| F2 | Multi-hop routing | Returns direct and 1–2 transfer routes across minibus, Sheger/Anbessa, and LRT. Never returns >2 transfers in MVP. |
| F3 | Fare estimator | Shows standard fare bracket per leg and total; includes “have exact change” note. |
| F4 | Offline route caching (PWA) | Searched routes viewable offline; installable PWA; service worker caches app shell and route JSON. |
| F5 | Bilingual toggle | All UI strings, landmark names, and boarding notes switch EN ↔ AM without losing route state. |
| F6 | Step navigation view | Per-leg boarding landmark, landmark call, transfer instruction, mode icon, and fare. |
| F7 | Route feedback | Fare-match and wait-time prompt after trip; feedback stored with node/edge + timestamp. |
| F8 | Outdated-route report | Button on every route card opens a lightweight report form (road closed / tera moved / fare changed). |

### 4.2 Phase 2 — Community & Real-Time Layer

| ID | Requirement | Acceptance Criteria |
|---|---|---|
| F9 | Tera Queue live status | Users at hubs can report: No Queue / 15-min Queue / No Taxis Available. Status decays after 30–45 min. |
| F10 | Route submission & moderation | Trusted users submit new lines; admin dashboard approves/rejects with diff view and audit log. |
| F11 | Telegram Mini-App | Web app loads inside Telegram WebApp; uses Telegram init data for lightweight auth; share button opens mini-app. |
| F12 | Queue-aware ranking | Routing weights incorporate recent queue reports; alternate route suggested when origin queue is high. |

### 4.3 Phase 3 — Sustainability / Growth

| ID | Requirement | Acceptance Criteria |
|---|---|---|
| F13 | Hyperlocal hub ads | Contextual banner for businesses near transfer hub (e.g. café at Megenagna); clearly labeled, non-intrusive, frequency-capped. |
| F14 | Late-night ride-hailing fallback | After 22:00, show optional “Minibuses rare — open Ride / Feres?” deep link; no automatic redirect. |
| F15 | Aggregated demand insights | Anonymous search counts by OD pair and time window; aggregated minimum threshold (e.g. ≥50 searches) before display/export. |

---

## 5. Data Model

### 5.1 Conceptual Model

The city is a **directed graph**:

- **Node** = landmark / tera / roundabout / station.
- **Edge** = one transit line segment between two nodes, with fare, duration, mode, and boarding notes.
- **Report** = time-stamped community observation attached to a node or edge.
- **FareRule** = standard fare bracket by mode/distance band, used to validate edge fares.

### 5.2 Core Entities

```ts
// Node: a landmark where a rider boards, transfers, or alights
type TransitNode = {
  id: string;                 // e.g. "megenagna"
  name_en: string;            // "Megenagna"
  name_am: string;            // "መገናኛ"
  aliases: string[];          // ["Megenagna Roundabout", "መገናኛ ክብ"]
  lat: number;
  lng: number;
  is_major_transfer_hub: boolean;
  kind: "tera" | "roundabout" | "bus_stop" | "lrt_station" | "landmark";
  notes_en?: string;          // "Cross the roundabout to the Arat Kilo line"
  notes_am?: string;
  verified_at?: string;
};

// Edge: a transit line segment
type TransitEdge = {
  id: string;                 // e.g. "minibus_bole_mexico"
  mode: "minibus" | "higer" | "sheger" | "anbessa" | "lrt";
  line_label?: string;        // "42", "Green Line", or undefined for taxis
  origin_node: string;        // node id
  destination_node: string;   // node id
  intermediate_landmarks: string[]; // ordered node ids or free-text landmarks
  fare_etb: number;
  estimated_duration_mins: number;
  boarding_notes_en: string;  // "Stand in front of Edna Mall"
  boarding_notes_am: string;
  conductor_call_am?: string; // "ሜክሲኮ፣ ሜክሲኮ"
  directional: boolean;       // true = one-way, false = both ways
  active: boolean;
  source: "seed" | "ambassador" | "community";
  verified_at?: string;
};

// Community report: queue, fare mismatch, closure
type TransitReport = {
  id: string;
  target_type: "node" | "edge";
  target_id: string;
  report_type: "queue_none" | "queue_15" | "queue_30" | "no_taxis" | "fare_mismatch" | "road_closed" | "tera_moved";
  value_minutes?: number;
  observed_fare_etb?: number;
  created_at: string;
  user_hash: string;          // privacy-preserving pseudonymous id
  trust_weight: number;       // 1 default, higher for verified ambassadors
};
```

### 5.3 PostgreSQL / PostGIS Tables

```sql
create table transit_nodes (
  id text primary key,
  name_en text not null,
  name_am text not null,
  aliases text[] default '{}',
  location geography(point, 4326) not null,
  is_major_transfer_hub boolean default false,
  kind text not null check (kind in ('tera','roundabout','bus_stop','lrt_station','landmark')),
  notes_en text,
  notes_am text,
  verified_at timestamptz
);
create index transit_nodes_location_gix on transit_nodes using gist (location);

create table transit_edges (
  id text primary key,
  mode text not null check (mode in ('minibus','higer','sheger','anbessa','lrt')),
  line_label text,
  origin_node text references transit_nodes(id),
  destination_node text references transit_nodes(id),
  intermediate_landmarks text[] default '{}',
  fare_etb numeric(6,2) not null,
  estimated_duration_mins int not null,
  boarding_notes_en text not null,
  boarding_notes_am text not null,
  conductor_call_am text,
  directional boolean default true,
  active boolean default true,
  source text default 'seed',
  verified_at timestamptz
);
create index transit_edges_origin_idx on transit_edges(origin_node);
create index transit_edges_dest_idx on transit_edges(destination_node);

create table transit_reports (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('node','edge')),
  target_id text not null,
  report_type text not null,
  value_minutes int,
  observed_fare_etb numeric(6,2),
  created_at timestamptz default now(),
  user_hash text not null,
  trust_weight numeric(3,2) default 1.0
);
create index transit_reports_target_time_idx on transit_reports(target_id, created_at desc);

create table fare_rules (
  mode text not null,
  distance_band_km int not null,
  fare_etb numeric(6,2) not null,
  updated_at timestamptz default now(),
  primary key (mode, distance_band_km)
);
```

**Geospatial use:** `find hubs within 500m of GPS` via `ST_DWithin(location, ST_MakePoint(lng, lat)::geography, 500)`.

---

## 6. Routing Engine Design

### 6.1 Graph Shape

- A rider's state is not just a node; it also includes the **current line/mode**, because transfers are costly.
- MVP allows at most **2 transfers**, so we can use either:
  1. **Dijkstra over expanded state** `(node, lineId, transfersUsed)`, or
  2. **Modified BFS** with depth = transfer count, then rank within depth.

**Recommendation:** Dijkstra over `(node, currentLineKey, transfersUsed)` with a composite cost. It naturally supports queue-aware weights in Phase 2 and avoids returning absurd 5-transfer routes.

### 6.2 Cost Function

```text
cost(edge, state) =
    w_time  * effective_duration_mins
  + w_fare  * (fare_etb / fare_normalizer)
  + w_transfer * transfer_penalty_if_line_changes
  + w_queue * recent_queue_penalty
  - w_hub * major_hub_bonus
```

Suggested MVP weights:

| Weight | Value | Rationale |
|---|---:|---|
| `w_time` | 1.0 | Time is primary. |
| `w_fare` | 2.0 | Fare matters, but 15 ETB should not dominate a 40-min trip. |
| `w_transfer` | 8.0 | Each transfer ≈ 8 min equivalent (crossing roundabout, waiting, uncertainty). |
| `w_queue` | 0 (MVP) → 1.0 (V2) | Queue only when reports exist. |
| `w_hub` | 0.5 | Slight preference for well-known hubs. |

`effective_duration_mins = estimated_duration_mins + median_recent_wait_minutes` (Phase 2).

### 6.3 Ranking Output

Return up to 3 paths:

1. **Fastest** — minimum total cost with time dominance.
2. **Cheapest** — minimum total fare among paths with ≤2 transfers.
3. **Fewest transfers** — minimum transfer count, tie-break by time.

If two labels would show the same path, show it once with multiple badges.

### 6.4 Routing Pseudocode

```text
function findRoutes(startNode, endNode, options):
  pq = min-heap
  dist = map<State, Cost>
  prev = map<State, Step>

  push(pq, State(startNode, line=null, transfers=0), 0)

  while pq not empty:
    state = pop_min(pq)

    if state.node == endNode:
      collect path via prev; continue   // keep searching for alternatives

    if state.transfers > 2: continue

    for edge in outgoingEdges(state.node):
      if !edge.active: continue
      if edge.directional == false, also consider reverse

      changingLine = state.line != edge.lineKey AND state.line != null
      nextTransfers = state.transfers + (changingLine ? 1 : 0)
      nextState = State(edge.destination_node, edge.lineKey, nextTransfers)

      cost = dist[state] + compositeCost(edge, state)
      if cost < dist[nextState]:
        dist[nextState] = cost
        prev[nextState] = Step(state, edge)
        push(pq, nextState, cost)

  paths = reconstructAll(endStates)
  return rankAndLabel(paths)   // fastest / cheapest / fewest transfers
```

### 6.5 Walking Legs

MVP models walking only as short access/egress legs:

- `walk_minutes` from GPS or chosen landmark to first boarding node.
- `walk_minutes` from final alighting node to destination landmark.
- Computed with PostGIS distance using ~80 m/min walking speed, capped at 10 min.
- Walking legs appear in the step list but are not given a fare.

### 6.6 Edge Cases

- **Start = destination:** show “You’re already there” with nearby landmark suggestions.
- **No route ≤2 transfers:** show partial route to nearest major hub + “ask at tera” guidance; log for data collection.
- **Ambiguous landmark name:** disambiguate by hub prominence and GPS proximity.
- **Late night (after 22:00):** apply reliability warning and show ride-hailing fallback (Phase 3).

---

## 7. Technical Architecture

### 7.1 Stack

| Layer | Choice | Reason |
|---|---|---|
| Frontend | Next.js (React), App Router | PWA support, small API routes, good static generation. |
| Styling | Tailwind CSS | Fast mobile-first UI, small production CSS. |
| Maps | Leaflet + OpenStreetMap tiles | Free, good Addis coverage, no Google Maps cost. |
| Backend | Next.js API routes / Supabase Edge Functions | Single deployment for MVP; low latency. |
| DB | PostgreSQL + PostGIS on Supabase or Railway | Geospatial queries, managed backups. |
| Auth | Anonymous user hash + optional Telegram init data | Low friction; no password required. |
| Offline | Service worker + IndexedDB (or localStorage for route cache) | Previously viewed routes available offline. |
| i18n | Lightweight dictionary JSON (`en.json`, `am.json`) | No heavy i18n library needed at MVP scale. |
| Hosting | Vercel / Railway / Cloudflare Pages | Cheap, fast global edge delivery. |

### 7.2 System Flow

```text
[Browser PWA]
   ├── Search UI (autocomplete, EN/AM toggle)
   ├── Route API  ──> [Routing Engine] ──> [Postgres/PostGIS]
   ├── Map View (Leaflet + OSM)
   ├── Route Cache (IndexedDB)
   └── Feedback / Queue Reports ──> [Reports API] ──> [Postgres]

[Admin Dashboard] ──> Moderation queue ──> transit_edges / transit_nodes
[Telegram Mini-App] ──> same PWA + Telegram WebApp SDK
```

### 7.3 Performance Budget (Low Bandwidth)

| Metric | Target |
|---|---:|
| Initial JS bundle | < 150 KB gzipped |
| First contentful paint on 3G | < 2 s |
| Route API response (p95) | < 400 ms |
| Route payload | < 8 KB per search |
| Map tiles loaded initially | ≤ 6 tiles; lazy-load on interaction |
| Offline route reopen | < 200 ms |

**Tactics:** dynamic import Leaflet only on map view, tree-shake icons, no heavy UI kit, static dictionary imports, HTTP caching for node/edge snapshots, service worker stale-while-revalidate for graph data.

---

## 8. Data Collection & Cold Start

### 8.1 Seed the Core 50

1. Manually map **15 largest transfer hubs**:
   - Megenagna, Mexico, Piassa/Piazza, Bole (Medhanialem/Brass), Mercato, Tor Hailoch, Kaliti, CMC, Arat Kilo, Sidist Kilo, Stadium, Jemo, Ayat, Saris, Legehar / Furi.
2. Map **~50 primary arterial lines** connecting them.
3. Validate with 5–10 local riders before public launch.
4. Target: cover ~70% of daily commutes with seed data.

### 8.2 Community Scaling

- **Campus ambassadors:** AAU (4 Kilo / 5 Kilo) and AASTU students map their daily routes in exchange for portfolio credit, data bundles, or leaderboard recognition.
- **Report button everywhere:** every route card includes `Report outdated route / road closed`.
- **Trust tiers:** seed = verified, ambassador = verified, community = pending review.
- **Moderation:** admin approves submitted edges with diff view; never auto-publish community lines in MVP.

### 8.3 Data Quality Loop

```text
Search → Route shown → Rider uses it → Fare/wait/queue feedback
       → Report aggregated → Confidence score updated
       → Low-confidence edges flagged → Ambassador verification task
```

Confidence score suggestion:

```text
confidence = 0.6*verified + 0.3*recent_feedback_match_rate + 0.1*freshness
```

Edges below 0.5 show a `Community-reported — verify locally` badge.

---

## 9. Implementation Phases & Milestones

### Phase 0 — Discovery & Setup (1 week)

- Finalize product name (`Mela Transit` vs `YeneRoute`).
- Confirm fare brackets and Amharic spellings with local reviewers.
- Create Supabase/Railway project, Next.js repo, CI.
- Deliverable: repo scaffold + schema migration + style guide.

### Phase 1 — MVP (6–8 weeks)

| Week | Milestone |
|---|---|
| 1–2 | Node/edge seed data entry (15 hubs, ~50 lines), admin seed script. |
| 2–3 | Search API + autocomplete (EN/AM aliases, hub ranking). |
| 3–4 | Routing engine with transfer-aware Dijkstra and ranking. |
| 4–5 | Route cards, step navigation, Weeyala card, fare display. |
| 5–6 | PWA service worker, offline route cache, bilingual toggle. |
| 6–7 | Feedback forms, outdated-route reports, admin moderation skeleton. |
| 7–8 | Field testing with 20–30 riders in Addis; fixes; launch. |

**MVP Definition of Done:** Tigist can complete CMC → Sidist Kilo and Dawit can find Bole → Mexico → Jemo using the app offline after one search.

### Phase 2 — Community & Real-Time (4–6 weeks post-MVP)

- Queue reporting UI + time-decay logic.
- Queue-aware routing weights.
- Route submission form + full admin dashboard.
- Telegram Mini-App wrapper and share flow.

### Phase 3 — Sustainability (ongoing)

- Hub-based contextual ads (manual first, no ad network at start).
- Late-night ride-hailing fallback links.
- Anonymous demand aggregation dashboard with privacy thresholds.

---

## 10. Testing Strategy

| Type | Approach |
|---|---|
| Unit tests | Cost function, transfer counting, fare total, Amharic alias matching. |
| Graph tests | Known OD pairs with expected hop sequences (Bole → Piassa, CMC → Sidist Kilo). |
| Integration tests | Search API → routing API → route payload shape. |
| E2E tests | Mobile viewport: search → route → navigation → feedback. |
| Offline tests | Load route, go offline, reload route from cache. |
| Field tests | 20–30 riders in Addis validate boarding notes and fares on real trips. |
| i18n tests | Toggle EN/AM mid-route, verify no state loss. |

---

## 11. Deployment & Operations

- **Environments:** `dev`, `staging`, `production`.
- **Migrations:** versioned SQL migrations; seed data committed as JSON + migration script.
- **Monitoring:** API latency, route-no-result rate, report volume, PWA install rate.
- **Backups:** daily Postgres backups; graph snapshot exported weekly.
- **Admin access:** restricted to verified maintainers; audit log for edits.

---

## 12. Metrics / KPIs

| Metric | MVP Target |
|---|---:|
| Landmark nodes seeded | ≥ 300 |
| Arterial lines seeded | ≥ 50 |
| Routes with valid result for common OD pairs | ≥ 85% |
| Median route search latency | < 400 ms |
| Riders completing a route with ≤1 correction report | ≥ 70% |
| Offline route reopen success | ≥ 95% |
| EN/AM toggle completion rate | ≥ 90% |

Phase 2 adds: queue reports per hub per day, route submissions approved, Telegram Mini-Aapp opens.

---

## 13. Risks & Mitigations

| Risk | Impact | Mitigation |
|---|---|---|
| Stale or wrong route data | riders get lost | Confidence scores, report button, ambassador verification, freshness timestamps. |
| Informal tera shifts due to construction | boarding instructions wrong | `Report road closed / tera moved`, fast admin edit, date-stamped notes. |
| Fare changes / overcharging | trust loss | Fare rules table with `updated_at`, community fare-match prompt, “exact change” guidance. |
| Poor OSM coverage in some areas | map unhelpful | Landmark-first UI works without map; map is secondary. |
| Low-bandwidth / expensive data | abandonment | <150 KB JS, cached graph snapshots, offline route cache. |
| Amharic font/voice support | Weeyala card fails on some devices | Bundle web font subset; text-first design; speech optional with fallback. |
| Community abuse / spam reports | bad queue data | Trust weights, rate limits, pseudonymous user hash, moderation. |
| Telegram policy changes | distribution blocked | PWA remains primary; Telegram is an enhancement, not dependency. |
| Privacy of demand data | ethical/legal concern | Aggregate thresholds, no individual tracking, clear opt-out for reports. |

---

## 14. Open Decisions

1. **Product name:** Mela Transit or YeneRoute.
2. **Hosting:** Supabase vs Railway for PostGIS.
3. **Fare source:** official brackets vs crowd-verified brackets; who signs off?
4. **Map prominence:** map-first vs landmark-list-first default view.
5. **Admin tooling:** build custom dashboard vs use a lightweight CMS (e.g. Retool/Appsmith) initially.
6. **Telegram auth:** anonymous user hash vs Telegram init-data identity.

---

## 15. Immediate Next Steps

1. Pick the product name and hosting provider.
2. Recruit 5–10 local reviewers for fare/landmark validation.
3. Create the seed hub list and 50-line spreadsheet in the agreed schema.
4. Scaffold the Next.js repo with schema migration and EN/AM dictionaries.
5. Build search + routing API first; UI comes second.

---

*This document is a plan only. No application code, database records, or deployed services have been created.*
