# EcoLoopChain

**EcoLoopChain** is an industrial symbiosis & circular logistics platform that turns one factory's waste into another manufacturer's verified raw material. It pairs **AI-assisted intake** (ONNX vision + PDF/OCR + Groq) with a **deterministic optimization & reservation engine** (NetworkX + OR-Tools SCIP MILP + atomic SQL transactions).

---

## How the Project Works

1. **Waste Intake & Quality Gate (`/generator`)**
   - A waste generator uploads a photo of the scrap and an optional lab report (PDF, image, or `.txt`).
   - `vision.py` runs the local ONNX waste classifier (`models/waste_classifier.onnx`) and returns the **top-3 material category predictions** with confidence scores for human confirmation.
   - `documents.py` extracts contamination %, moisture %, and lab details via `pdfplumber` / OCR + Groq (with regex fallback).
   - `engine.check_quality()` validates the batch against ReMA/ISRI-aligned standards (`Data/seed/quality_standards.csv`) and blocks batches missing mandatory lab verification.

2. **Natural-Language Demand & Pathway Discovery (`/manufacturer`)**
   - A manufacturer enters a requirement in plain English (e.g. *"20 t of food-grade rPET pellets within 400 km under ₹60,000/t"*).
   - `nlp.py` parses material, quantity, distance, price ceiling, and deadline into a structured demand.
   - `graph.py` (NetworkX) traverses `material_transformation_rules.csv` and `material_compatibility.csv` to discover direct matches, approved substitutes, and **multi-stage recovery pathways** (e.g. *PET bottle scrap → Sorted bales → Washed flakes → Food-grade rPET pellets*).

3. **Deterministic OR-Tools Optimisation (`engine.py`)**
   - `engine.build_candidates()` filters batches by distance, quality status, and **delivery deadline** (`distance / 40 kmph + stages × 0.5 days`).
   - `engine.optimize()` solves a Mixed-Integer Linear Program (OR-Tools SCIP) to minimize total delivered cost (**material + multi-stage processing + road transport + ₹2,500 fixed pickup**), while enforcing **batch availability** and **facility daily capacity (`capacity_t_per_day`)**.
   - Every plan displays savings vs. virgin material, a Chart.js cost breakdown, inventory before/after, and a one-click **WhatsApp supplier offer** + **printable Offer PDF**.

4. **Human Approval, Atomic Reservation & QR Passports (`/approvals`, `/plans/{id}`, `/passport/{id}`)**
   - Both the buyer and every assigned seller must approve a plan—nothing is reserved automatically.
   - Once all parties approve, `workflow.reserve()` decrements `batches.available_t` inside a **single atomic SQL transaction** (`available_t >= qty`), preventing double-booking (returning `409 Conflict` if stock was taken) and issuing a **QR Material Passport** for each allocation.

5. **On-Site Handover & Autonomous Recovery (`/collector`, `/admin`)**
   - Drivers and receiving teams scan the QR code (`/passport/{id}`) to **Dispatch**, **Accept**, or **Reject** on site.
   - If a supplier cancels a batch or a load fails inspection on arrival, `workflow.cancel_batch()` / `passport_event("reject")` automatically releases unaffected tonnes, marks the plan disrupted, and re-runs OR-Tools excluding the failed batch to propose a replacement plan in milliseconds.

6. **Digital Twin, Impact & AI Copilot (`/twin`, `/impact`, `/copilot`)**
   - **Digital Twin (`/twin`)**: Simulates a full month of orders twice—*Usual way* (nearest supplier, no pre-shipment gate, phone recovery) vs. *With EcoLoop*—and replays deliveries on an interactive map.
   - **Impact (`/impact`)**: Tracks tonnes diverted, CO₂e avoided, ₹ saved vs. virgin, equivalent mature trees/year, and 20 documented real-world industrial symbiosis benchmarks (`Data/seed/real_symbiosis_cases.csv`).
   - **AI Copilot (`/copilot`)**: Grounded RAG Q&A (`FastEmbed` + `Data/supabase/` chunks + Groq, with TF-IDF fallback and post-LLM guardrails).

---

## How the Components Connect

```text
┌─────────────────────────────────────────────────────────────────────────┐
│  Frontend (Jinja2 + Vanilla JS + Three.js + Leaflet + Chart.js)         │
│  / (3D Journey) · /overview · /login · /generator · /manufacturer       │
│  /collector · /map · /approvals · /twin · /impact · /copilot · /admin   │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ REST JSON + SSE (/api/*)
┌───────────────────────────────────▼─────────────────────────────────────┐
│  FastAPI Application (app/main.py)                                      │
│  ├── app/routers/pages.py   HTML views & role session cookies           │
│  └── app/routers/api.py     Intake, matching, approvals, QR, twin, RAG  │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │
┌───────────────────────────────────▼─────────────────────────────────────┐
│  Core Services (app/services/)                                          │
│  ├── workflow.py   Orchestrates intake, approvals, atomic reserve, SSE  │
│  ├── engine.py     Quality gate + OR-Tools SCIP MILP + route optimiser  │
│  ├── graph.py      NetworkX multi-stage material transformation graph   │
│  ├── twin.py       Baseline vs. EcoLoop discrete-event simulator        │
│  ├── vision.py     ONNX Runtime waste photo classifier                  │
│  ├── documents.py  PDF/OCR + Groq lab report extractor                  │
│  ├── nlp.py        Natural-language demand parser                       │
│  └── knowledge.py  FastEmbed / TF-IDF RAG + guardrails                  │
└───────────────────────────────────┬─────────────────────────────────────┘
                                    │ SQLAlchemy 2.0
┌───────────────────────────────────▼─────────────────────────────────────┐
│  Storage Layer (app/db.py)                                              │
│  ├── Local SQLite (Data/ecoloop.db) — default zero-config fallback      │
│  └── Supabase Postgres (via DATABASE_URL) + pgvector (knowledge_chunks) │
└─────────────────────────────────────────────────────────────────────────┘
```

---

## Quick Start

```bash
# 1. Create virtual environment and install dependencies
python -m venv .venv
# Windows: .venv\Scripts\activate  |  macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

# 2. Configure environment (optional — runs locally on SQLite + fallbacks without keys)
cp .env.example .env

# 3. Start the server
uvicorn app.main:app --reload
```

Open **http://localhost:8000/** for the 3D Journey intro, or **http://localhost:8000/login** to pick a role (`Waste generator`, `Manufacturer`, `Collector / processor`, or `Admin`).

### Run Tests

```bash
pytest -q
```

All **21 acceptance tests** in `tests/test_ecoloop.py` run offline against an isolated SQLite database.

---

## Environment Variables (`.env`)

| Variable | Purpose | Required |
|---|---|---|
| `GROQ_API_KEY` | Groq LLM for demand parsing, lab report OCR/extraction & Copilot | Optional (regex/deterministic fallback active if unset) |
| `DATABASE_URL` | Supabase Postgres Session Pooler URI (`postgresql://...`) | Optional (defaults to local `Data/ecoloop.db`) |
| `SUPABASE_URL` / `SUPABASE_KEY` | Used by `ingestion/embed_and_store.py` for pgvector upload | Optional |
| `BASE_URL` | Public URL encoded inside generated QR passports | Optional (defaults to `http://localhost:8000`) |
