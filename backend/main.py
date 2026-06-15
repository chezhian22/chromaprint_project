from fastapi import FastAPI, HTTPException, Depends, Header
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from jose import JWTError, jwt
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from typing import Optional, List
from datetime import datetime, timedelta, date
from zoneinfo import ZoneInfo
from math import ceil
import uuid
import json
import os
import re
from dotenv import load_dotenv
from litellm import completion
load_dotenv(os.path.join(os.path.dirname(__file__), ".env"))

from sqlalchemy import create_engine, Column, String, Integer, Float, Text, Boolean, event
from sqlalchemy.orm import declarative_base, sessionmaker, Session
from sqlalchemy.exc import OperationalError

# ── Config ─────────────────────────────────────────────────────────────────────

DATABASE_URL = "sqlite:///./chromaprint.db"
IST          = ZoneInfo("Asia/Kolkata")

# ── JWT Auth ────────────────────────────────────────────────────────────────────

SECRET_KEY         = "chromaprint-secret-2026-xK9mP3qR7vN1wZ"
ALGORITHM          = "HS256"
TOKEN_EXPIRE_HOURS = 8

USERS_DB = {
    "kumar":     {"password": "kumar123",  "name": "Kumar",     "role": "planner"},
    "priya":     {"password": "priya123",  "name": "Priya",     "role": "planner"},
    "operator1": {"password": "op1pass",   "name": "Operator1", "role": "operator"},
    "operator2": {"password": "op2pass",   "name": "Operator2", "role": "operator"},
    "qcteam":    {"password": "qcpass",    "name": "QC Team",   "role": "qc"},
    "dispatch":  {"password": "disppass",  "name": "Dispatch",  "role": "dispatch"},
    "sales":     {"password": "salespass", "name": "Sales",     "role": "sales"},
}

bearer_scheme = HTTPBearer()

PLANNER_TOKENS = {
    "kumar-secret-token-001": "Kumar",
    "priya-secret-token-002": "Priya",
    "operator-token-001":     "Operator1",
    "operator-token-002":     "Operator2",
    "qc-token-001":           "QC Team",
    "dispatch-token-001":     "Dispatch",
    "sales-token-001":        "Sales",
}

PLANNER_ROLES = {
    "kumar-secret-token-001": "planner",
    "priya-secret-token-002": "planner",
    "operator-token-001":     "operator",
    "operator-token-002":     "operator",
    "qc-token-001":           "qc",
    "dispatch-token-001":     "dispatch",
    "sales-token-001":        "sales",
}

ACTIVE_STATUSES = [
    "In Queue", "Production In Progress", "Production Hold",
    "Production Completed", "QC In Progress", "QC Completed", "Dispatched"
]

STATUS_TRANSITIONS = {
    "In Queue":              "Production In Progress",
    "Production In Progress":"Production Completed",
    "Production Hold":       "Production In Progress",
    "Production Completed":  "QC In Progress",
    "QC In Progress":        "QC Completed",
    "QC Completed":          "Dispatched",
    "Dispatched":            "Closed",
    "Closed":                None,
}

# ── Database ───────────────────────────────────────────────────────────────────

engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})

@event.listens_for(engine, "connect")
def set_pragma(dbapi_conn, _):
    c = dbapi_conn.cursor()
    c.execute("PRAGMA journal_mode=WAL")
    c.execute("PRAGMA synchronous=NORMAL")
    c.execute("PRAGMA busy_timeout=5000")
    c.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

# ── ORM Models ─────────────────────────────────────────────────────────────────

class MachineMaster(Base):
    __tablename__ = "machine_master"
    id              = Column(String, primary_key=True)
    name            = Column(String, nullable=False)
    speed_per_shift = Column(Integer, nullable=False)
    unit            = Column(String, default="Metres")
    min_colours     = Column(Integer, default=0)
    max_colours     = Column(Integer, default=0)
    changeover_mins = Column(Integer, default=60)
    is_active       = Column(Boolean, default=True)


class ERPOrder(Base):
    __tablename__ = "erp_orders"
    id               = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    po_no            = Column(String, nullable=False, unique=True)
    customer         = Column(String, nullable=False)
    label_type       = Column(String, nullable=False)
    order_qty        = Column(Integer, nullable=False)
    labels_per_metre = Column(Float, nullable=False)
    colours_required = Column(Integer, nullable=False)
    is_used          = Column(Boolean, default=False)


class JobCard(Base):
    __tablename__ = "job_cards"
    id                = Column(String, primary_key=True, index=True)
    po_no             = Column(String, nullable=False)
    po_style          = Column(String, nullable=False)
    customer          = Column(String, nullable=False)
    machine_id        = Column(String, nullable=False)
    machine_name      = Column(String, nullable=False)
    order_qty         = Column(Integer, nullable=False)
    excess_pct        = Column(Float, nullable=False, default=5.0)
    total_qty         = Column(Integer, nullable=False)
    metres_to_produce = Column(Float, nullable=False)
    shift_hours       = Column(Integer, default=8)
    pre_prod_days     = Column(Integer, default=2)
    production_days   = Column(Integer, default=1)
    post_prod_days    = Column(Integer, default=2)
    order_date            = Column(String, nullable=False)
    machine_free_date     = Column(String, nullable=False)
    production_start      = Column(String, nullable=False)
    production_end        = Column(String, nullable=False)
    predicted_date        = Column(String, nullable=False)
    confirmed_date        = Column(String, nullable=False)
    confirmed_by          = Column(String, nullable=False)
    prod_start_actual     = Column(String, nullable=True)
    prod_end_actual       = Column(String, nullable=True)
    prod_confirmed_by     = Column(String, nullable=True)
    qc_start_date         = Column(String, nullable=True)
    qc_end_date           = Column(String, nullable=True)
    qc_confirmed_by       = Column(String, nullable=True)
    qa_passed             = Column(Boolean, nullable=True)
    labels_passed         = Column(Integer, nullable=True)
    labels_rejected       = Column(Integer, nullable=True)
    rejection_reason      = Column(Text, nullable=True)
    reprint_required      = Column(Boolean, nullable=True)
    dispatch_date         = Column(String, nullable=True)
    dispatch_confirmed_by = Column(String, nullable=True)
    courier_name          = Column(String, nullable=True)
    tracking_no           = Column(String, nullable=True)
    box_count             = Column(Integer, nullable=True)
    weight_kg             = Column(Float, nullable=True)
    payment_confirmed     = Column(Boolean, nullable=True)
    invoice_no            = Column(String, nullable=True)
    payment_date          = Column(String, nullable=True)
    closed_at             = Column(String, nullable=True)
    closed_by             = Column(String, nullable=True)
    status                = Column(String, default="In Queue")
    status_updated_by     = Column(String, nullable=True)
    status_updated_at     = Column(String, nullable=True)
    status_note           = Column(Text, nullable=True)
    priority              = Column(Integer, default=99)
    version               = Column(Integer, default=1)
    # Split support
    split_part            = Column(Integer, nullable=True)   # e.g. 1, 2, 3
    split_total           = Column(Integer, nullable=True)   # total splits for this PO
    split_qty             = Column(Integer, nullable=True)   # this split's order qty


class DailyTarget(Base):
    __tablename__ = "daily_targets"
    id               = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    machine_id       = Column(String, nullable=False, index=True)
    date             = Column(String, nullable=False)
    shift_hours      = Column(Integer, default=8)
    changeover_count = Column(Integer, default=1)
    effective_metres = Column(Float, nullable=False)
    set_by           = Column(String, nullable=False)
    set_at           = Column(String, nullable=False)


class OperatorActual(Base):
    __tablename__ = "operator_actuals"
    id             = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    job_id         = Column(String, nullable=False, index=True)
    date           = Column(String, nullable=False)
    target_metres  = Column(Float, nullable=False)
    actual_metres  = Column(Float, nullable=True)
    hours_worked   = Column(Float, nullable=True)   # NEW
    efficiency_pct = Column(Float, nullable=True)   # NEW
    operator_name  = Column(String, nullable=False)
    status         = Column(String, nullable=False)
    hold_reason    = Column(Text, nullable=True)
    note           = Column(Text, nullable=True)
    entered_at     = Column(String, nullable=False)


class QCRecord(Base):
    __tablename__ = "qc_records"
    id               = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    job_id           = Column(String, nullable=False, index=True)
    qc_start_date    = Column(String, nullable=True)
    qc_end_date      = Column(String, nullable=True)
    qa_passed        = Column(Boolean, nullable=True)
    labels_passed    = Column(Integer, nullable=True)
    labels_rejected  = Column(Integer, nullable=True)
    rejection_reason = Column(Text, nullable=True)
    reprint_required = Column(Boolean, nullable=True)
    qc_by            = Column(String, nullable=False)
    note             = Column(Text, nullable=True)
    entered_at       = Column(String, nullable=False)


class DispatchRecord(Base):
    __tablename__ = "dispatch_records"
    id            = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    job_id        = Column(String, nullable=False, index=True)
    dispatch_date = Column(String, nullable=False)
    courier_name  = Column(String, nullable=False)
    tracking_no   = Column(String, nullable=False)
    box_count     = Column(Integer, nullable=True)
    weight_kg     = Column(Float, nullable=True)
    dispatched_by = Column(String, nullable=False)
    note          = Column(Text, nullable=True)
    entered_at    = Column(String, nullable=False)


class ClosureRecord(Base):
    __tablename__ = "closure_records"
    id                = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    job_id            = Column(String, nullable=False, index=True)
    invoice_no        = Column(String, nullable=False)
    payment_date      = Column(String, nullable=False)
    payment_confirmed = Column(Boolean, nullable=False)
    closed_by         = Column(String, nullable=False)
    closing_note      = Column(Text, nullable=True)
    entered_at        = Column(String, nullable=False)


class ChangeLog(Base):
    __tablename__ = "change_logs"
    id        = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    job_id    = Column(String, nullable=False, index=True)
    planner   = Column(String, nullable=False)
    field     = Column(String, nullable=False)
    old_value = Column(String)
    new_value = Column(String)
    reason    = Column(Text)
    impact    = Column(Text, nullable=True)
    timestamp = Column(String, nullable=False)


class CascadeLog(Base):
    __tablename__ = "cascade_logs"
    id                 = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    triggered_by       = Column(String, nullable=False)
    timestamp          = Column(String, nullable=False)
    primary_job_id     = Column(String, nullable=False)
    primary_action     = Column(String, nullable=False)
    primary_reason     = Column(Text, nullable=False)
    machine_id         = Column(String, nullable=False)
    impacted_jobs_json = Column(Text, nullable=False)
    total_impacted     = Column(Integer, default=0)


class Prediction(Base):
    __tablename__ = "predictions"
    id               = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    po_no            = Column(String, nullable=False)
    customer         = Column(String, nullable=False)
    machine_id       = Column(String, nullable=False)
    machine_name     = Column(String, nullable=False)
    order_qty        = Column(Integer, nullable=False)
    labels_per_metre = Column(Float, nullable=False)
    excess_pct       = Column(Float, nullable=False)
    shift_hours      = Column(Integer, nullable=False)
    metres_per_hour  = Column(Float, nullable=False)
    daily_output     = Column(Float, nullable=False)
    metres_needed    = Column(Float, nullable=False)
    metres_to_produce= Column(Float, nullable=False)
    pieces_delivered = Column(Integer, nullable=False)
    extra_pieces     = Column(Integer, nullable=False)
    production_days  = Column(Integer, nullable=False)
    pre_prod_days    = Column(Integer, nullable=False)
    post_prod_days   = Column(Integer, nullable=False)
    order_date       = Column(String, nullable=False)
    machine_free_date= Column(String, nullable=False)
    pre_prod_end     = Column(String, nullable=False)
    production_start = Column(String, nullable=False)
    production_end   = Column(String, nullable=False)
    predicted_date   = Column(String, nullable=False)
    confirmed_date   = Column(String, nullable=True)
    confirmed_by     = Column(String, nullable=True)
    confirmed_at     = Column(String, nullable=True)
    job_card_id      = Column(String, nullable=True)
    created_at       = Column(String, nullable=False)


Base.metadata.create_all(bind=engine)

# ── Seed Data ──────────────────────────────────────────────────────────────────

MACHINES_SEED = [
    {"id":"gallus-8",    "name":"8 Colour Gallus",  "speed_per_shift":22000,"unit":"Metres","min_colours":1,"max_colours":8,  "changeover_mins":60},
    {"id":"gallus-9",    "name":"9 Colour Gallus",  "speed_per_shift":8000, "unit":"Metres","min_colours":1,"max_colours":9,  "changeover_mins":60},
    {"id":"gallus-10",   "name":"10 Colour Gallus", "speed_per_shift":22000,"unit":"Metres","min_colours":1,"max_colours":10, "changeover_mins":60},
    {"id":"omet-uv",     "name":"Omet UV",           "speed_per_shift":15000,"unit":"Metres","min_colours":0,"max_colours":0,  "changeover_mins":60},
    {"id":"water-based", "name":"Water Based",       "speed_per_shift":22000,"unit":"Metres","min_colours":0,"max_colours":0,  "changeover_mins":60},
    {"id":"offset",      "name":"Offset",            "speed_per_shift":40000,"unit":"Sheets","min_colours":0,"max_colours":0,  "changeover_mins":60},
    {"id":"uv-graphics", "name":"UV Graphics",       "speed_per_shift":25000,"unit":"Metres","min_colours":0,"max_colours":0,  "changeover_mins":60},
]

ERP_ORDERS_SEED = [
    {"po_no":"PO-5001","customer":"Reliance Pack",     "label_type":"RECT-A4","order_qty":50000, "labels_per_metre":20,"colours_required":8},
    {"po_no":"PO-5002","customer":"Hindustan Unilever","label_type":"SQR-B3", "order_qty":30000, "labels_per_metre":15,"colours_required":9},
    {"po_no":"PO-5003","customer":"ITC Agro",          "label_type":"TRI-C2", "order_qty":80000, "labels_per_metre":25,"colours_required":8},
    {"po_no":"PO-5004","customer":"Parle Foods",       "label_type":"RECT-D1","order_qty":20000, "labels_per_metre":10,"colours_required":10},
    {"po_no":"PO-5005","customer":"Amul Dairy",        "label_type":"OVL-A1", "order_qty":100000,"labels_per_metre":30,"colours_required":8},
    {"po_no":"PO-5006","customer":"Nestle India",      "label_type":"RECT-B2","order_qty":45000, "labels_per_metre":18,"colours_required":9},
    {"po_no":"PO-5007","customer":"Britannia Ind",     "label_type":"RECT-C1","order_qty":60000, "labels_per_metre":22,"colours_required":8},
    {"po_no":"PO-5008","customer":"Marico Ltd",        "label_type":"SQR-A2", "order_qty":25000, "labels_per_metre":12,"colours_required":10},
]

SAMPLE_JOBS = [
  {"id":"JC-2026-015","po_no":"PO-4415","po_style":"TRI-B2","customer":"Hindustan Zinc","machine_id":"uv-graphics","machine_name":"UV Graphics","order_qty":6500,"excess_pct":5.0,"total_qty":6825,"metres_to_produce":455.0,"shift_hours":8,"pre_prod_days":2,"production_days":2,"post_prod_days":2,"order_date":"2026-05-11","machine_free_date":"2026-05-11","production_start":"2026-05-13","production_end":"2026-05-14","predicted_date":"2026-05-18","confirmed_date":"2026-05-18","confirmed_by":"Kumar","status":"In Queue","prod_start_actual":None,"prod_end_actual":None,"prod_confirmed_by":None,"qc_start_date":None,"qc_end_date":None,"qc_confirmed_by":None,"qa_passed":None,"labels_passed":None,"labels_rejected":None,"rejection_reason":None,"reprint_required":None,"dispatch_date":None,"dispatch_confirmed_by":None,"courier_name":None,"tracking_no":None,"box_count":None,"weight_kg":None,"payment_confirmed":None,"invoice_no":None,"payment_date":None,"closed_at":None,"closed_by":None,"status_updated_by":None,"status_updated_at":None,"status_note":None,"priority":15,"version":1},
]


def seed_all(db: Session):
    if db.query(MachineMaster).count() == 0:
        for m in MACHINES_SEED:
            db.add(MachineMaster(**m))
        db.commit()
        print(f"[seed] {len(MACHINES_SEED)} machines added.") 
    if db.query(ERPOrder).count() == 0:
        for o in ERP_ORDERS_SEED:
            db.add(ERPOrder(**o))
        db.commit()
        print(f"[seed] {len(ERP_ORDERS_SEED)} ERP orders added.")
    # Insert only missing job cards (safe to re-run)
    added = 0
    for j in SAMPLE_JOBS:
        if not db.query(JobCard).filter(JobCard.id == j["id"]).first():
            db.add(JobCard(**j))
            added += 1
    if added:
        db.commit()
        print(f"[seed] {added} new job card(s) added.")
    else:
        print("[seed] All job cards already present.")


with SessionLocal() as db:
    seed_all(db)

# ── FastAPI ────────────────────────────────────────────────────────────────────

app = FastAPI(title="Chromaprint Delivery Intelligence", version="6.0.0")
app.add_middleware(CORSMiddleware,
    allow_origins=["http://localhost:5173","http://localhost:3000"],
    allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

# ── Auth Route ─────────────────────────────────────────────────────────────────

class LoginRequest(BaseModel):
    username: str
    password: str

@app.post("/auth/login")
def login(req: LoginRequest):
    user = USERS_DB.get(req.username.strip().lower())
    if not user or user["password"] != req.password:
        raise HTTPException(status_code=401, detail="Invalid username or password.")
    payload = {
        "sub":  req.username,
        "name": user["name"],
        "role": user["role"],
        "exp":  datetime.now(IST) + timedelta(hours=TOKEN_EXPIRE_HOURS),
    }
    token = jwt.encode(payload, SECRET_KEY, algorithm=ALGORITHM)
    return {
        "access_token": token,
        "token_type":   "bearer",
        "name":         user["name"],
        "role":         user["role"],
    }

# ── Auth ───────────────────────────────────────────────────────────────────────

def _decode_token(credentials: HTTPAuthorizationCredentials = Depends(bearer_scheme)) -> dict:
    try:
        payload = jwt.decode(credentials.credentials, SECRET_KEY, algorithms=[ALGORITHM])
        name = payload.get("name")
        role = payload.get("role")
        if not name:
            raise HTTPException(status_code=401, detail="Invalid token.")
        return {"name": name, "role": role}
    except JWTError:
        raise HTTPException(status_code=401, detail="Token invalid or expired.")

def get_user(user: dict = Depends(_decode_token)) -> dict:
    return user

def get_planner(user: dict = Depends(_decode_token)) -> str:
    if user["role"] != "planner":
        raise HTTPException(status_code=403, detail="Planner access required.")
    return user["name"]

def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()

# ── Helpers ────────────────────────────────────────────────────────────────────

def now_ist() -> str:
    return datetime.now(IST).strftime("%Y-%m-%d %H:%M:%S %Z")

def today_ist() -> str:
    return datetime.now(IST).strftime("%Y-%m-%d")

def parse_date(d: str) -> date:
    return datetime.strptime(d, "%Y-%m-%d").date()

def fmt_date(d: date) -> str:
    return d.strftime("%Y-%m-%d")

def add_working_days(start: date, days: int) -> date:
    current = start
    added = 0
    while added < days:
        current += timedelta(days=1)
        if current.weekday() != 6:
            added += 1
    return current

def compute_risk(exp: str, pred: str) -> str:
    diff = (parse_date(pred) - parse_date(exp)).days
    if diff <= 0:   return "On Track"
    elif diff <= 2: return "Slight Delay"
    return "At Risk"

def get_period_dates(period: str):
    """Return (from_date, to_date) for a given period string."""
    today = date.today()
    if period == "today":
        return today_ist(), today_ist()
    elif period == "week":
        start = today - timedelta(days=today.weekday())
        return fmt_date(start), today_ist()
    elif period == "month":
        start = today.replace(day=1)
        return fmt_date(start), today_ist()
    elif period == "year":
        start = today.replace(month=1, day=1)
        return fmt_date(start), today_ist()
    return None, None

def calc_efficiency(actual_metres: float, hours_worked: float, std_per_shift: float) -> float:
    """Efficiency = actual / (hours_worked x std_per_hour) x 100"""
    if not actual_metres or not hours_worked or not std_per_shift:
        return 0.0
    std_per_hour = std_per_shift / 8
    max_possible = std_per_hour * hours_worked
    if max_possible <= 0:
        return 0.0
    return round(min((actual_metres / max_possible) * 100, 100), 1)

def get_compatible_machine_ids(colours: int, db: Session) -> list:
    machines = db.query(MachineMaster).filter(MachineMaster.is_active == True).all()
    return [m.id for m in machines if m.min_colours != 0 and m.min_colours <= colours <= m.max_colours]

def get_machine_last_end_date(machine_id: str, db: Session) -> str:
    job = db.query(JobCard).filter(
        JobCard.machine_id == machine_id,
        JobCard.status.in_(["In Queue","Production In Progress","Production Hold"])
    ).order_by(JobCard.production_end.desc()).first()
    return job.production_end if job else today_ist()

def job_to_dict(j: JobCard) -> dict:
    return {
        "id": j.id, "po_no": j.po_no, "po_style": j.po_style,
        "customer": j.customer, "machine_id": j.machine_id, "machine_name": j.machine_name,
        "order_qty": j.order_qty, "excess_pct": j.excess_pct,
        "total_qty": j.total_qty, "metres_to_produce": j.metres_to_produce,
        "shift_hours": j.shift_hours, "pre_prod_days": j.pre_prod_days,
        "production_days": j.production_days, "post_prod_days": j.post_prod_days,
        "timeline": {
            "order_date": j.order_date, "machine_free_date": j.machine_free_date,
            "production_start": j.production_start, "production_end": j.production_end,
            "prod_start_actual": j.prod_start_actual, "prod_end_actual": j.prod_end_actual,
            "prod_confirmed_by": j.prod_confirmed_by,
            "qc_start_date": j.qc_start_date, "qc_end_date": j.qc_end_date,
            "qc_confirmed_by": j.qc_confirmed_by,
            "dispatch_date": j.dispatch_date, "dispatch_confirmed_by": j.dispatch_confirmed_by,
            "predicted_date": j.predicted_date, "confirmed_date": j.confirmed_date,
            "confirmed_by": j.confirmed_by,
            "closed_at": j.closed_at, "closed_by": j.closed_by, "payment_date": j.payment_date,
        },
        "qc": {
            "qa_passed": j.qa_passed, "labels_passed": j.labels_passed,
            "labels_rejected": j.labels_rejected, "rejection_reason": j.rejection_reason,
            "reprint_required": j.reprint_required,
        },
        "dispatch": {
            "courier_name": j.courier_name, "tracking_no": j.tracking_no,
            "box_count": j.box_count, "weight_kg": j.weight_kg,
        },
        "closure": {
            "payment_confirmed": j.payment_confirmed, "invoice_no": j.invoice_no,
            "payment_date": j.payment_date,
        },
        "status": j.status, "status_updated_by": j.status_updated_by,
        "status_updated_at": j.status_updated_at, "status_note": j.status_note,
        "priority": j.priority, "version": j.version,
        "risk": compute_risk(j.confirmed_date, j.predicted_date),
        "next_status": STATUS_TRANSITIONS.get(j.status),
        "production_start": j.production_start,
        "predicted_date": j.predicted_date,
        "confirmed_date": j.confirmed_date,
        "split_part":     j.split_part,
        "split_total":    j.split_total,
        "split_qty":      j.split_qty,
    }

def log_to_dict(l: ChangeLog) -> dict:
    return {
        "id": l.id, "job_id": l.job_id, "planner": l.planner,
        "field": l.field, "old_value": l.old_value, "new_value": l.new_value,
        "reason": l.reason, "impact": l.impact, "timestamp": l.timestamp,
    }

def calculate_cascade(machine_id: str, from_date: str, days_pushed: int, db: Session) -> list:
    jobs = db.query(JobCard).filter(
        JobCard.machine_id == machine_id,
        JobCard.production_start >= from_date,
        JobCard.status.in_(["In Queue","Production In Progress","Production Hold"]),
    ).order_by(JobCard.production_start).all()
    impacts = []
    for j in jobs:
        old_delivery = j.confirmed_date
        new_date     = add_working_days(parse_date(old_delivery), days_pushed)
        new_delivery = fmt_date(new_date)
        impacts.append({
            "job_id": j.id, "customer": j.customer,
            "old_delivery": old_delivery, "new_delivery": new_delivery,
            "days_pushed": (new_date - parse_date(old_delivery)).days,
            "risk": compute_risk(old_delivery, new_delivery),
        })
    return impacts

# ── Schemas ────────────────────────────────────────────────────────────────────

class PredictRequest(BaseModel):
    po_no: str; order_date: str; shift_hours: int = 8
    excess_pct: float = 5.0; pre_prod_days: int = 2
    post_prod_days: int = 2; machine_id: Optional[str] = None
    split_qty: Optional[int] = None   # if set, use this qty instead of full order qty

class ConfirmRequest(BaseModel):
    prediction_id: str; confirmed_date: str
    reason: Optional[str] = "Planner confirmed prediction"

class ChangeRequest(BaseModel):
    job_id: str; new_start_date: Optional[str] = None
    new_confirmed_date: Optional[str] = None
    reason: str; expected_version: int

class AgentCheckRequest(BaseModel):
    job_id: str; new_start_date: str

class OperatorUpdateRequest(BaseModel):
    job_id:            str
    date:              str
    target_metres:     float
    actual_metres:     Optional[float] = None
    hours_worked:      Optional[float] = None   # NEW — hours operator worked
    status:            str
    prod_start_actual: Optional[str] = None
    prod_end_actual:   Optional[str] = None
    hold_reason:       Optional[str] = None
    note:              Optional[str] = None

class QCUpdateRequest(BaseModel):
    job_id: str; qc_start_date: Optional[str] = None
    qc_end_date: Optional[str] = None; qa_passed: Optional[bool] = None
    labels_passed: Optional[int] = None; labels_rejected: Optional[int] = None
    rejection_reason: Optional[str] = None; reprint_required: Optional[bool] = None
    note: Optional[str] = None

class DispatchRequest(BaseModel):
    job_id: str; dispatch_date: str; courier_name: str
    tracking_no: str; box_count: int; weight_kg: float
    note: Optional[str] = None

class ClosureRequest(BaseModel):
    job_id: str; payment_confirmed: bool
    invoice_no: str; payment_date: str
    closing_note: Optional[str] = None

class DailyTargetRequest(BaseModel):
    machine_id: str; date: str
    shift_hours: int = 8; changeover_count: int = 1

# ── Routes — Machines & ERP ────────────────────────────────────────────────────

@app.get("/machines")
def get_machines(db: Session = Depends(get_db)):
    machines = db.query(MachineMaster).filter(MachineMaster.is_active == True).all()
    result = []
    for m in machines:
        last_end = get_machine_last_end_date(m.id, db)
        free_from = fmt_date(parse_date(last_end) + timedelta(days=1))
        result.append({
            "id": m.id, "name": m.name, "speed_per_shift": m.speed_per_shift,
            "unit": m.unit, "min_colours": m.min_colours, "max_colours": m.max_colours,
            "changeover_mins": m.changeover_mins, "metres_per_hour": m.speed_per_shift / 8,
            "last_job_end": last_end, "free_from": free_from,
        })
    return result

@app.get("/erp/orders")
def get_erp_orders(db: Session = Depends(get_db)):
    orders = db.query(ERPOrder).filter(ERPOrder.is_used == False).all()
    return [{"id": o.id, "po_no": o.po_no, "customer": o.customer,
             "label_type": o.label_type, "order_qty": o.order_qty,
             "labels_per_metre": o.labels_per_metre, "colours_required": o.colours_required}
            for o in orders]

# ── Routes — Jobs ──────────────────────────────────────────────────────────────

@app.get("/jobs")
def list_jobs(status: Optional[str] = None, show_closed: bool = False, db: Session = Depends(get_db)):
    q = db.query(JobCard)
    if status:
        q = q.filter(JobCard.status == status)
    elif not show_closed:
        q = q.filter(JobCard.status.in_(ACTIVE_STATUSES))
    return [job_to_dict(j) for j in q.order_by(JobCard.production_start, JobCard.priority).all()]

@app.get("/jobs/summary")
def jobs_summary(db: Session = Depends(get_db)):
    all_jobs = db.query(JobCard).all()
    summary = {s: sum(1 for j in all_jobs if j.status == s) for s in STATUS_TRANSITIONS.keys()}
    summary["Total"] = len(all_jobs)
    return summary

@app.get("/jobs/{job_id}")
def get_job(job_id: str, db: Session = Depends(get_db)):
    job = db.query(JobCard).filter(JobCard.id == job_id).first()
    if not job: raise HTTPException(status_code=404, detail="Job not found")
    return job_to_dict(job)

@app.get("/jobs/{job_id}/chain")
def get_job_chain(job_id: str, db: Session = Depends(get_db)):
    job = db.query(JobCard).filter(JobCard.id == job_id).first()
    if not job: raise HTTPException(status_code=404, detail="Job not found")
    logs = db.query(ChangeLog).filter(ChangeLog.job_id == job_id).order_by(ChangeLog.timestamp).all()
    return {"job": job_to_dict(job), "change_history": [log_to_dict(l) for l in logs]}

@app.post("/agent/check")
def agent_check(req: AgentCheckRequest, planner: str = Depends(get_planner), db: Session = Depends(get_db)):
    job = db.query(JobCard).filter(JobCard.id == req.job_id).first()
    if not job: raise HTTPException(status_code=404, detail="Job not found")
    conflicts = db.query(JobCard).filter(
        JobCard.id != req.job_id, JobCard.machine_id == job.machine_id,
        JobCard.production_start == req.new_start_date,
        JobCard.status.in_(["In Queue","Production In Progress","Production Hold"]),
    ).all()
    impact = [{"job_id": c.id, "customer": c.customer,
               "current_delivery": c.confirmed_date,
               "projected_delivery": fmt_date(add_working_days(parse_date(c.confirmed_date), 1)),
               "risk": compute_risk(c.confirmed_date, fmt_date(add_working_days(parse_date(c.confirmed_date), 1)))}
              for c in conflicts]
    severity = "ok" if not conflicts else ("warning" if len(conflicts) == 1 else "danger")
    message  = (f"Machine {job.machine_name} is free on {req.new_start_date}." if not conflicts
                else f"Machine {job.machine_name} has {len(conflicts)} conflict(s) on {req.new_start_date}.")
    return {"machine": job.machine_name, "requested_date": req.new_start_date,
            "conflicts": [job_to_dict(c) for c in conflicts],
            "impact": impact, "message": message, "severity": severity, "checked_at": now_ist()}

@app.post("/jobs/{job_id}/change")
def change_job(job_id: str, req: ChangeRequest, planner: str = Depends(get_planner), db: Session = Depends(get_db)):
    try:
        job = db.query(JobCard).filter(JobCard.id == job_id).with_for_update().first()
    except OperationalError:
        raise HTTPException(status_code=503, detail="DB busy.")
    if not job: raise HTTPException(status_code=404, detail="Job not found")
    if job.version != req.expected_version:
        raise HTTPException(status_code=409, detail="Record modified by another user. Please refresh.")
    ts = now_ist(); changes = []
    if req.new_start_date and req.new_start_date != job.production_start:
        old = job.production_start; job.production_start = req.new_start_date
        changes.append(ChangeLog(job_id=job_id, planner=planner, field="Production Start",
            old_value=old, new_value=req.new_start_date, reason=req.reason, impact=None, timestamp=ts))
    if req.new_confirmed_date and req.new_confirmed_date != job.confirmed_date:
        old = job.confirmed_date
        diff = (parse_date(req.new_confirmed_date) - parse_date(old)).days
        impact_str = f"+{diff}d delay" if diff > 0 else f"{abs(diff)}d earlier" if diff < 0 else "No change"
        job.confirmed_date = req.new_confirmed_date; job.predicted_date = req.new_confirmed_date
        changes.append(ChangeLog(job_id=job_id, planner=planner, field="Confirmed Delivery Date",
            old_value=old, new_value=req.new_confirmed_date, reason=req.reason,
            impact=f"{impact_str} | Risk: {compute_risk(old, req.new_confirmed_date)}", timestamp=ts))
    for c in changes: db.add(c)
    job.version += 1; db.commit(); db.refresh(job)
    return {"job": job_to_dict(job), "changes": [log_to_dict(c) for c in changes]}

# ── Routes — Operator ──────────────────────────────────────────────────────────

@app.post("/operator/actual")
def operator_actual(req: OperatorUpdateRequest, user: dict = Depends(get_user), db: Session = Depends(get_db)):
    job = db.query(JobCard).filter(JobCard.id == req.job_id).first()
    if not job: raise HTTPException(status_code=404, detail="Job not found")
    ts = now_ist(); old_status = job.status

    # Calculate efficiency if hours and actual provided
    efficiency_pct = None
    if req.hours_worked and req.actual_metres and job.metres_to_produce and job.production_days:
        std_per_shift  = job.metres_to_produce / job.production_days
        efficiency_pct = calc_efficiency(req.actual_metres, req.hours_worked, std_per_shift)

    if req.status == "Production In Progress":
        if old_status == "In Queue":
            if not req.prod_start_actual:
                raise HTTPException(status_code=400, detail="prod_start_actual is required.")
            job.prod_start_actual = req.prod_start_actual
            job.prod_confirmed_by = user["name"]
        job.status = "Production In Progress"
    elif req.status == "Production Hold":
        if not req.hold_reason:
            raise HTTPException(status_code=400, detail="hold_reason is required.")
        job.status = "Production Hold"
    elif req.status == "Production Completed":
        if not req.prod_end_actual:
            raise HTTPException(status_code=400, detail="prod_end_actual is required.")
        if req.actual_metres is None:
            raise HTTPException(status_code=400, detail="actual_metres is required.")
        job.prod_end_actual   = req.prod_end_actual
        job.prod_confirmed_by = user["name"]
        job.status = "Production Completed"

    job.status_updated_by = user["name"]
    job.status_updated_at = ts
    job.status_note = req.note or req.hold_reason
    job.version += 1

    # Save/update actual record
    actual = db.query(OperatorActual).filter(
        OperatorActual.job_id == req.job_id,
        OperatorActual.date   == req.date
    ).first()
    if actual:
        actual.actual_metres  = req.actual_metres
        actual.hours_worked   = req.hours_worked
        actual.efficiency_pct = efficiency_pct
        actual.status         = req.status
        actual.hold_reason    = req.hold_reason
        actual.note           = req.note
        actual.entered_at     = ts
    else:
        db.add(OperatorActual(
            job_id=req.job_id, date=req.date,
            target_metres=req.target_metres,
            actual_metres=req.actual_metres,
            hours_worked=req.hours_worked,
            efficiency_pct=efficiency_pct,
            operator_name=user["name"],
            status=req.status,
            hold_reason=req.hold_reason,
            note=req.note, entered_at=ts,
        ))

    db.add(ChangeLog(job_id=req.job_id, planner=user["name"], field="Status",
        old_value=old_status, new_value=req.status,
        reason=req.note or req.hold_reason or f"Operator updated to {req.status}",
        impact=(f"Actual: {req.actual_metres}m | Hours: {req.hours_worked}h | Efficiency: {efficiency_pct}%"
                if req.actual_metres else None),
        timestamp=ts))

    db.commit(); db.refresh(job)
    return {"job": job_to_dict(job), "efficiency_pct": efficiency_pct,
            "message": f"Status updated to {req.status}"}


@app.get("/operator/activity")
def operator_activity(
    operator_name: Optional[str] = None,
    period: str = "today",
    db: Session = Depends(get_db)
):
    """Get operator activity — daily, weekly, monthly, yearly."""
    from_date, to_date = get_period_dates(period)
    if not from_date:
        raise HTTPException(status_code=400, detail="Invalid period. Use: today, week, month, year")

    q = db.query(OperatorActual).filter(
        OperatorActual.date >= from_date,
        OperatorActual.date <= to_date,
    )
    if operator_name:
        q = q.filter(OperatorActual.operator_name == operator_name)

    actuals = q.order_by(OperatorActual.date.desc()).all()

    rows = []
    for a in actuals:
        job = db.query(JobCard).filter(JobCard.id == a.job_id).first()
        rows.append({
            "date":           a.date,
            "job_id":         a.job_id,
            "customer":       job.customer if job else "—",
            "machine_name":   job.machine_name if job else "—",
            "operator_name":  a.operator_name,
            "target_metres":  a.target_metres,
            "actual_metres":  a.actual_metres,
            "hours_worked":   a.hours_worked,
            "efficiency_pct": a.efficiency_pct,
            "status":         a.status,
            "hold_reason":    a.hold_reason,
            "note":           a.note,
            "achievement_pct": round((a.actual_metres / a.target_metres * 100), 1)
                               if a.actual_metres and a.target_metres else None,
        })

    total_target = sum(r["target_metres"] or 0 for r in rows)
    total_actual = sum(r["actual_metres"] or 0 for r in rows)
    total_hours  = sum(r["hours_worked"] or 0 for r in rows)
    avg_efficiency = round(sum(r["efficiency_pct"] or 0 for r in rows) / len(rows), 1) if rows else 0

    return {
        "period":    period,
        "from_date": from_date,
        "to_date":   to_date,
        "rows":      rows,
        "summary": {
            "total_jobs":      len(rows),
            "total_target":    round(total_target, 1),
            "total_actual":    round(total_actual, 1),
            "total_hours":     round(total_hours, 1),
            "avg_efficiency":  avg_efficiency,
            "achievement_pct": round((total_actual / total_target * 100), 1) if total_target else 0,
            "outstanding":     round(total_target - total_actual, 1),
        }
    }

# ── Routes — Daily Target ──────────────────────────────────────────────────────

@app.post("/daily-targets")
def set_daily_target(req: DailyTargetRequest, planner: str = Depends(get_planner), db: Session = Depends(get_db)):
    machine = db.query(MachineMaster).filter(MachineMaster.id == req.machine_id).first()
    if not machine: raise HTTPException(status_code=404, detail="Machine not found")
    metres_per_hour  = machine.speed_per_shift / 8
    changeover_loss  = (machine.changeover_mins / 60) * metres_per_hour * max(req.changeover_count - 1, 0)
    effective_metres = (metres_per_hour * req.shift_hours) - changeover_loss
    existing = db.query(DailyTarget).filter(DailyTarget.machine_id == req.machine_id, DailyTarget.date == req.date).first()
    if existing:
        existing.shift_hours = req.shift_hours; existing.changeover_count = req.changeover_count
        existing.effective_metres = effective_metres; existing.set_by = planner; existing.set_at = now_ist()
    else:
        db.add(DailyTarget(machine_id=req.machine_id, date=req.date,
            shift_hours=req.shift_hours, changeover_count=req.changeover_count,
            effective_metres=effective_metres, set_by=planner, set_at=now_ist()))
    db.commit()
    return {"machine_id": req.machine_id, "machine_name": machine.name, "date": req.date,
            "shift_hours": req.shift_hours, "effective_metres": effective_metres, "set_by": planner}

@app.get("/daily-targets")
def get_daily_targets(machine_id: Optional[str] = None, date: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(DailyTarget)
    if machine_id: q = q.filter(DailyTarget.machine_id == machine_id)
    if date:       q = q.filter(DailyTarget.date == date)
    return [{"id": t.id, "machine_id": t.machine_id, "date": t.date,
             "shift_hours": t.shift_hours, "changeover_count": t.changeover_count,
             "effective_metres": t.effective_metres, "set_by": t.set_by, "set_at": t.set_at}
            for t in q.order_by(DailyTarget.date).all()]

# ── Routes — QC ────────────────────────────────────────────────────────────────

@app.post("/qc/update")
def qc_update(req: QCUpdateRequest, user: dict = Depends(get_user), db: Session = Depends(get_db)):
    job = db.query(JobCard).filter(JobCard.id == req.job_id).first()
    if not job: raise HTTPException(status_code=404, detail="Job not found")
    if job.status not in ["Production Completed","QC In Progress"]:
        raise HTTPException(status_code=400, detail=f"Job must be Production Completed or QC In Progress.")
    ts = now_ist(); old_status = job.status
    if req.qc_start_date and job.status == "Production Completed":
        job.qc_start_date = req.qc_start_date; job.qc_confirmed_by = user["name"]
        job.status = "QC In Progress"
    if req.qc_end_date and job.status == "QC In Progress":
        if req.qa_passed is None: raise HTTPException(status_code=400, detail="qa_passed required.")
        if req.labels_passed is None: raise HTTPException(status_code=400, detail="labels_passed required.")
        job.qc_end_date = req.qc_end_date; job.qc_confirmed_by = user["name"]
        job.qa_passed = req.qa_passed; job.labels_passed = req.labels_passed
        job.labels_rejected = req.labels_rejected; job.rejection_reason = req.rejection_reason
        job.reprint_required = req.reprint_required; job.status = "QC Completed"
    job.status_updated_by = user["name"]; job.status_updated_at = ts
    job.status_note = req.note; job.version += 1
    # Save QC record
    db.add(QCRecord(job_id=req.job_id, qc_start_date=req.qc_start_date, qc_end_date=req.qc_end_date,
        qa_passed=req.qa_passed, labels_passed=req.labels_passed, labels_rejected=req.labels_rejected,
        rejection_reason=req.rejection_reason, reprint_required=req.reprint_required,
        qc_by=user["name"], note=req.note, entered_at=ts))
    db.add(ChangeLog(job_id=req.job_id, planner=user["name"], field="QC Status",
        old_value=old_status, new_value=job.status,
        reason=req.note or f"QC updated to {job.status}",
        impact=f"Passed: {req.labels_passed}, Rejected: {req.labels_rejected}" if req.labels_passed else None,
        timestamp=ts))
    db.commit(); db.refresh(job)
    return {"job": job_to_dict(job), "message": f"QC status: {job.status}"}


@app.get("/qc/activity")
def qc_activity(period: str = "today", db: Session = Depends(get_db)):
    """QC team activity — daily, weekly, monthly, yearly."""
    from_date, to_date = get_period_dates(period)
    records = db.query(QCRecord).filter(
        QCRecord.entered_at >= from_date,
        QCRecord.entered_at <= to_date + " 23:59:59",
    ).order_by(QCRecord.entered_at.desc()).all()
    rows = []
    for r in records:
        job = db.query(JobCard).filter(JobCard.id == r.job_id).first()
        rows.append({
            "job_id": r.job_id, "customer": job.customer if job else "—",
            "qc_start_date": r.qc_start_date, "qc_end_date": r.qc_end_date,
            "qa_passed": r.qa_passed, "labels_passed": r.labels_passed,
            "labels_rejected": r.labels_rejected, "rejection_reason": r.rejection_reason,
            "reprint_required": r.reprint_required, "qc_by": r.qc_by,
            "entered_at": r.entered_at,
        })
    total_passed   = sum(r["labels_passed"]   or 0 for r in rows)
    total_rejected = sum(r["labels_rejected"] or 0 for r in rows)
    return {
        "period": period, "from_date": from_date, "to_date": to_date,
        "rows": rows,
        "summary": {
            "total_jobs":      len(rows),
            "total_passed":    total_passed,
            "total_rejected":  total_rejected,
            "rejection_rate":  round(total_rejected / (total_passed + total_rejected) * 100, 1)
                               if (total_passed + total_rejected) > 0 else 0,
        }
    }

# ── Routes — Dispatch ──────────────────────────────────────────────────────────

@app.post("/dispatch/update")
def dispatch_update(req: DispatchRequest, user: dict = Depends(get_user), db: Session = Depends(get_db)):
    job = db.query(JobCard).filter(JobCard.id == req.job_id).first()
    if not job: raise HTTPException(status_code=404, detail="Job not found")
    if job.status != "QC Completed":
        raise HTTPException(status_code=400, detail="Job must be QC Completed.")
    ts = now_ist()
    job.dispatch_date = req.dispatch_date; job.dispatch_confirmed_by = user["name"]
    job.courier_name = req.courier_name; job.tracking_no = req.tracking_no
    job.box_count = req.box_count; job.weight_kg = req.weight_kg
    job.status = "Dispatched"; job.status_updated_by = user["name"]
    job.status_updated_at = ts; job.status_note = req.note; job.version += 1
    db.add(DispatchRecord(job_id=req.job_id, dispatch_date=req.dispatch_date,
        courier_name=req.courier_name, tracking_no=req.tracking_no,
        box_count=req.box_count, weight_kg=req.weight_kg,
        dispatched_by=user["name"], note=req.note, entered_at=ts))
    db.add(ChangeLog(job_id=req.job_id, planner=user["name"], field="Dispatch",
        old_value="QC Completed", new_value="Dispatched",
        reason=req.note or f"Dispatched via {req.courier_name}",
        impact=f"Tracking: {req.tracking_no} | Date: {req.dispatch_date}", timestamp=ts))
    db.commit(); db.refresh(job)
    return {"job": job_to_dict(job), "message": f"Dispatched on {req.dispatch_date}"}


@app.get("/dispatch/activity")
def dispatch_activity(period: str = "today", db: Session = Depends(get_db)):
    """Dispatch team activity — daily, weekly, monthly, yearly."""
    from_date, to_date = get_period_dates(period)
    records = db.query(DispatchRecord).filter(
        DispatchRecord.dispatch_date >= from_date,
        DispatchRecord.dispatch_date <= to_date,
    ).order_by(DispatchRecord.dispatch_date.desc()).all()
    rows = []
    for r in records:
        job = db.query(JobCard).filter(JobCard.id == r.job_id).first()
        rows.append({
            "job_id": r.job_id, "customer": job.customer if job else "—",
            "dispatch_date": r.dispatch_date, "courier_name": r.courier_name,
            "tracking_no": r.tracking_no, "box_count": r.box_count,
            "weight_kg": r.weight_kg, "dispatched_by": r.dispatched_by,
        })
    return {
        "period": period, "from_date": from_date, "to_date": to_date, "rows": rows,
        "summary": {
            "total_dispatched": len(rows),
            "total_boxes":  sum(r["box_count"] or 0 for r in rows),
            "total_weight": round(sum(r["weight_kg"] or 0 for r in rows), 1),
        }
    }

# ── Routes — Closure ──────────────────────────────────────────────────────────

@app.post("/closure/close")
def close_job(req: ClosureRequest, user: dict = Depends(get_user), db: Session = Depends(get_db)):
    job = db.query(JobCard).filter(JobCard.id == req.job_id).first()
    if not job: raise HTTPException(status_code=404, detail="Job not found")
    if job.status != "Dispatched":
        raise HTTPException(status_code=400, detail="Job must be Dispatched to close.")
    if not job.qa_passed: raise HTTPException(status_code=400, detail="QA not passed.")
    if not job.dispatch_date: raise HTTPException(status_code=400, detail="Not dispatched.")
    if not req.payment_confirmed: raise HTTPException(status_code=400, detail="Payment not confirmed.")

    # Split check — block closure if remaining qty is unplanned
    erp = db.query(ERPOrder).filter(ERPOrder.po_no == job.po_no).first()
    if erp and not erp.is_used:
        all_splits    = db.query(JobCard).filter(JobCard.po_no == job.po_no).all()
        planned_qty   = sum(j.order_qty for j in all_splits)
        remaining_qty = erp.order_qty - planned_qty
        if remaining_qty > 0:
            raise HTTPException(
                status_code=400,
                detail=f"Cannot close. {remaining_qty:,} pcs still unplanned for {job.po_no} "
                       f"(Total: {erp.order_qty:,}, Planned: {planned_qty:,}). "
                       f"Please create the remaining split job card first."
            )
    ts = now_ist()
    job.payment_confirmed = req.payment_confirmed; job.invoice_no = req.invoice_no
    job.payment_date = req.payment_date; job.closed_at = ts; job.closed_by = user["name"]
    job.status = "Closed"; job.status_updated_by = user["name"]
    job.status_updated_at = ts; job.status_note = req.closing_note; job.version += 1
    db.add(ClosureRecord(job_id=req.job_id, invoice_no=req.invoice_no,
        payment_date=req.payment_date, payment_confirmed=req.payment_confirmed,
        closed_by=user["name"], closing_note=req.closing_note, entered_at=ts))
    db.add(ChangeLog(job_id=req.job_id, planner=user["name"], field="Closure",
        old_value="Dispatched", new_value="Closed",
        reason=req.closing_note or "Payment confirmed",
        impact=f"Invoice: {req.invoice_no} | Payment: {req.payment_date}", timestamp=ts))
    db.commit(); db.refresh(job)
    return {"job": job_to_dict(job), "message": f"Job {req.job_id} closed."}


@app.get("/sales/activity")
def sales_activity(period: str = "today", db: Session = Depends(get_db)):
    """Sales closure activity — daily, weekly, monthly, yearly."""
    from_date, to_date = get_period_dates(period)
    records = db.query(ClosureRecord).filter(
        ClosureRecord.payment_date >= from_date,
        ClosureRecord.payment_date <= to_date,
    ).order_by(ClosureRecord.payment_date.desc()).all()
    rows = []
    for r in records:
        job = db.query(JobCard).filter(JobCard.id == r.job_id).first()
        rows.append({
            "job_id": r.job_id, "customer": job.customer if job else "—",
            "invoice_no": r.invoice_no, "payment_date": r.payment_date,
            "payment_confirmed": r.payment_confirmed, "closed_by": r.closed_by,
            "closing_note": r.closing_note,
            "order_qty": job.order_qty if job else 0,
            "dispatch_date": job.dispatch_date if job else None,
        })
    return {
        "period": period, "from_date": from_date, "to_date": to_date, "rows": rows,
        "summary": {"total_closed": len(rows), "total_orders": sum(r["order_qty"] or 0 for r in rows)}
    }

# ── Routes — Predict ───────────────────────────────────────────────────────────

@app.post("/predict")
def predict_delivery(req: PredictRequest, planner: str = Depends(get_planner), db: Session = Depends(get_db)):
    erp = db.query(ERPOrder).filter(ERPOrder.po_no == req.po_no).first()
    if not erp: raise HTTPException(status_code=404, detail="PO not found")
    # Use split_qty if provided, else full order qty
    effective_qty     = req.split_qty if req.split_qty and req.split_qty > 0 else erp.order_qty
    metres_needed     = effective_qty / erp.labels_per_metre
    metres_to_produce = metres_needed * (1 + req.excess_pct / 100)
    pieces_delivered  = int(metres_to_produce * erp.labels_per_metre)
    extra_pieces      = pieces_delivered - effective_qty
    compatible_ids    = get_compatible_machine_ids(erp.colours_required, db)
    if not compatible_ids:
        all_m = db.query(MachineMaster).filter(MachineMaster.is_active==True, MachineMaster.min_colours==0).all()
        compatible_ids = [m.id for m in all_m]
    machine_options = []
    for mid in compatible_ids:
        machine = db.query(MachineMaster).filter(MachineMaster.id == mid).first()
        if not machine: continue
        metres_per_hour = machine.speed_per_shift / 8
        daily_output    = metres_per_hour * req.shift_hours
        prod_days       = ceil(metres_to_produce / daily_output)
        last_end        = get_machine_last_end_date(mid, db)
        free_date       = parse_date(last_end)
        pre_end         = add_working_days(free_date, req.pre_prod_days)
        prod_start      = pre_end + timedelta(days=1)
        while prod_start.weekday() == 6: prod_start += timedelta(days=1)
        prod_end        = add_working_days(prod_start - timedelta(days=1), prod_days)
        predicted_date  = add_working_days(prod_end, req.post_prod_days)
        machine_options.append({
            "machine_id": mid, "machine_name": machine.name,
            "speed_per_shift": machine.speed_per_shift,
            "metres_per_hour": metres_per_hour, "daily_output": daily_output,
            "production_days": prod_days, "machine_free_from": fmt_date(free_date),
            "pre_prod_end": fmt_date(pre_end), "production_start": fmt_date(prod_start),
            "production_end": fmt_date(prod_end), "predicted_date": fmt_date(predicted_date),
        })
    machine_options.sort(key=lambda x: x["predicted_date"])
    selected = next((m for m in machine_options if m["machine_id"] == req.machine_id), machine_options[0]) if req.machine_id else machine_options[0]
    # Calculate split info
    confirmed_splits = db.query(JobCard).filter(JobCard.po_no == erp.po_no).all()
    confirmed_qty    = sum(j.order_qty for j in confirmed_splits)
    remaining_qty    = erp.order_qty - confirmed_qty - (effective_qty if req.split_qty else 0)

    pred = Prediction(
        po_no=erp.po_no, customer=erp.customer,
        machine_id=selected["machine_id"], machine_name=selected["machine_name"],
        order_qty=erp.order_qty, labels_per_metre=erp.labels_per_metre,
        excess_pct=req.excess_pct, shift_hours=req.shift_hours,
        metres_per_hour=selected["metres_per_hour"], daily_output=selected["daily_output"],
        metres_needed=metres_needed, metres_to_produce=metres_to_produce,
        pieces_delivered=pieces_delivered, extra_pieces=extra_pieces,
        production_days=selected["production_days"],
        pre_prod_days=req.pre_prod_days, post_prod_days=req.post_prod_days,
        order_date=req.order_date, machine_free_date=selected["machine_free_from"],
        pre_prod_end=selected["pre_prod_end"], production_start=selected["production_start"],
        production_end=selected["production_end"], predicted_date=selected["predicted_date"],
        created_at=now_ist(),
    )
    db.add(pred); db.commit(); db.refresh(pred)
    return {
        "prediction_id": pred.id,
        "erp": {"po_no": erp.po_no, "customer": erp.customer, "label_type": erp.label_type,
                 "order_qty": erp.order_qty, "labels_per_metre": erp.labels_per_metre, "colours_required": erp.colours_required},
        "roll_calculation": {"metres_needed": round(metres_needed,2), "excess_pct": req.excess_pct,
            "metres_to_produce": round(metres_to_produce,2), "pieces_delivered": pieces_delivered, "extra_pieces": extra_pieces},
        "shift": {"shift_hours": req.shift_hours, "metres_per_hour": selected["metres_per_hour"], "daily_output": selected["daily_output"]},
        "selected_machine": selected, "machine_options": machine_options,
        "timeline": {"order_date": req.order_date, "machine_free_from": selected["machine_free_from"],
            "pre_prod_end": selected["pre_prod_end"], "production_start": selected["production_start"],
            "production_end": selected["production_end"], "predicted_date": selected["predicted_date"],
            "pre_prod_days": req.pre_prod_days, "production_days": selected["production_days"], "post_prod_days": req.post_prod_days},
        "cascade_preview": calculate_cascade(selected["machine_id"], selected["production_start"], selected["production_days"], db),
        "split_info": {
            "total_order_qty":  erp.order_qty,
            "effective_qty":    effective_qty,
            "confirmed_qty":    confirmed_qty,
            "remaining_after":  remaining_qty,
            "is_split":         req.split_qty is not None and req.split_qty < erp.order_qty,
            "split_part":       len(confirmed_splits) + 1,
        },
    }

@app.post("/predict/confirm")
def confirm_prediction(req: ConfirmRequest, planner: str = Depends(get_planner), db: Session = Depends(get_db)):
    pred = db.query(Prediction).filter(Prediction.id == req.prediction_id).first()
    if not pred: raise HTTPException(status_code=404, detail="Prediction not found")
    erp = db.query(ERPOrder).filter(ERPOrder.po_no == pred.po_no).first()
    ts  = now_ist(); count = db.query(JobCard).count()
    job_id = f"JC-2026-{str(count + 11).zfill(3)}"
    cascade_impacts = calculate_cascade(pred.machine_id, pred.production_start, pred.production_days, db)
    # Split tracking
    existing_splits = db.query(JobCard).filter(JobCard.po_no == pred.po_no).all()
    split_part      = len(existing_splits) + 1
    effective_qty   = pred.order_qty  # already stored correctly in prediction

    job = JobCard(
        id=job_id, po_no=pred.po_no, po_style=erp.label_type if erp else "UNKNOWN",
        customer=pred.customer, machine_id=pred.machine_id, machine_name=pred.machine_name,
        order_qty=pred.order_qty, excess_pct=pred.excess_pct,
        total_qty=pred.pieces_delivered, metres_to_produce=pred.metres_to_produce,
        shift_hours=pred.shift_hours, pre_prod_days=pred.pre_prod_days,
        production_days=pred.production_days, post_prod_days=pred.post_prod_days,
        order_date=pred.order_date, machine_free_date=pred.machine_free_date,
        production_start=pred.production_start, production_end=pred.production_end,
        predicted_date=pred.predicted_date, confirmed_date=req.confirmed_date,
        confirmed_by=planner, status="In Queue",
        priority=db.query(JobCard).count() + 1, version=1,
        status_updated_by=planner, status_updated_at=ts,
        split_part=split_part, split_qty=effective_qty,
    )
    db.add(job)
    pred.confirmed_date=req.confirmed_date; pred.confirmed_by=planner
    pred.confirmed_at=ts; pred.job_card_id=job_id
    # Mark ERP as used only when all qty is covered
    if erp:
        total_confirmed = sum(j.order_qty for j in existing_splits) + effective_qty
        if total_confirmed >= erp.order_qty:
            erp.is_used = True
    for impact in cascade_impacts:
        ij = db.query(JobCard).filter(JobCard.id == impact["job_id"]).first()
        if ij:
            old = ij.confirmed_date; ij.confirmed_date=impact["new_delivery"]; ij.predicted_date=impact["new_delivery"]; ij.version+=1
            db.add(ChangeLog(job_id=impact["job_id"], planner=planner, field="Confirmed Delivery Date",
                old_value=old, new_value=impact["new_delivery"], reason=f"Cascade from {job_id}",
                impact=f"+{impact['days_pushed']}d | Risk: {impact['risk']}", timestamp=ts))
    if cascade_impacts:
        db.add(CascadeLog(triggered_by=planner, timestamp=ts, primary_job_id=job_id,
            primary_action="New job created", primary_reason=req.reason, machine_id=pred.machine_id,
            impacted_jobs_json=json.dumps(cascade_impacts), total_impacted=len(cascade_impacts)))
    db.add(ChangeLog(job_id=job_id, planner=planner, field="Prediction Confirmed",
        old_value=pred.predicted_date, new_value=req.confirmed_date,
        reason=req.reason, impact="Job card created", timestamp=ts))
    db.commit()
    return {"job_card_id": job_id, "customer": pred.customer, "machine": pred.machine_name,
            "predicted_date": pred.predicted_date, "confirmed_date": req.confirmed_date,
            "confirmed_by": planner, "cascade_applied": len(cascade_impacts),
            "message": f"Job card {job_id} created."}

# ── Routes — Logs ──────────────────────────────────────────────────────────────

@app.get("/logs")
def get_logs(job_id: Optional[str]=None, planner: Optional[str]=None, db: Session=Depends(get_db)):
    q = db.query(ChangeLog)
    if job_id:  q = q.filter(ChangeLog.job_id  == job_id)
    if planner: q = q.filter(ChangeLog.planner == planner)
    return [log_to_dict(l) for l in q.order_by(ChangeLog.timestamp.desc()).all()]

@app.get("/cascade-logs")
def get_cascade_logs(db: Session = Depends(get_db)):
    logs = db.query(CascadeLog).order_by(CascadeLog.timestamp.desc()).all()
    return [{"id":l.id,"triggered_by":l.triggered_by,"timestamp":l.timestamp,
             "primary_job_id":l.primary_job_id,"primary_action":l.primary_action,
             "primary_reason":l.primary_reason,"machine_id":l.machine_id,
             "impacted_jobs":json.loads(l.impacted_jobs_json),"total_impacted":l.total_impacted}
            for l in logs]

@app.get("/gantt")
def get_gantt(db: Session = Depends(get_db)):
    jobs = db.query(JobCard).filter(JobCard.status.in_(ACTIVE_STATUSES)).order_by(JobCard.production_start, JobCard.priority).all()
    return [{"id":j.id,"po_no":j.po_no,"customer":j.customer,"machine_id":j.machine_id,
             "machine_name":j.machine_name,"qty":j.total_qty,"start_date":j.production_start,
             "end_date":j.production_end,"confirmed_date":j.confirmed_date,
             "predicted_date":j.predicted_date,"status":j.status,
             "risk":compute_risk(j.confirmed_date,j.predicted_date),
             "order_date":j.order_date,"metres":j.metres_to_produce,
             "shift_hours":j.shift_hours,"production_days":j.production_days,
             "excess_pct":j.excess_pct,"confirmed_by":j.confirmed_by} for j in jobs]

@app.get("/erp/orders/dashboard")
def erp_dashboard(db: Session = Depends(get_db)):
    """Returns new POs and incomplete splits in one call."""
    # All unused ERPs — new POs not started yet
    new_pos = db.query(ERPOrder).filter(ERPOrder.is_used == False).all()

    # Find POs that have some job cards but not fully covered
    # These are ERPs where is_used=False but some job cards exist
    incomplete = []
    all_used_po_nos = set(
        j[0] for j in db.query(JobCard.po_no).distinct().all()
        if j[0]
    )

    new_pos_list   = []
    incomplete_list = []

    for erp in new_pos:
        splits = db.query(JobCard).filter(JobCard.po_no == erp.po_no).all()
        planned_qty   = sum(j.order_qty for j in splits)
        remaining_qty = erp.order_qty - planned_qty

        erp_dict = {
            "po_no":          erp.po_no,
            "customer":       erp.customer,
            "label_type":     erp.label_type,
            "order_qty":      erp.order_qty,
            "labels_per_metre": erp.labels_per_metre,
            "colours_required": erp.colours_required,
        }

        if not splits:
            # No job cards yet — fresh PO
            new_pos_list.append(erp_dict)
        else:
            # Has some splits but not complete
            incomplete_list.append({
                **erp_dict,
                "planned_qty":   planned_qty,
                "remaining_qty": remaining_qty,
                "splits": [
                    {
                        "job_id":       j.id,
                        "split_part":   j.split_part,
                        "order_qty":    j.order_qty,
                        "status":       j.status,
                        "machine_name": j.machine_name,
                        "confirmed_date": j.confirmed_date,
                    }
                    for j in splits
                ],
            })

    return {
        "new_pos":           new_pos_list,
        "incomplete_splits": incomplete_list,
    }


# ── Two-Agent Chat ─────────────────────────────────────────────────────────────

GROQ_API_KEY = os.getenv("GROQ_API_KEY", "")
os.environ["GROQ_API_KEY"] = GROQ_API_KEY

SQL_WRITER_PROMPT = """You are a SQL expert for a Chromaprint manufacturing SQLite database.
Given a natural language question, write a single valid SELECT SQL query.

Schema:
- job_cards(id, po_no, po_style, customer, machine_id, machine_name, order_qty, excess_pct, total_qty, metres_to_produce, shift_hours, pre_prod_days, production_days, post_prod_days, order_date, machine_free_date, production_start, production_end, predicted_date, confirmed_date, confirmed_by, prod_start_actual, prod_end_actual, prod_confirmed_by, qc_start_date, qc_end_date, qc_confirmed_by, qa_passed, labels_passed, labels_rejected, rejection_reason, reprint_required, dispatch_date, dispatch_confirmed_by, courier_name, tracking_no, box_count, weight_kg, payment_confirmed, invoice_no, payment_date, closed_at, closed_by, status, status_updated_by, status_updated_at, status_note, priority, version)
- operator_actuals(id, job_id, date, target_metres, actual_metres, hours_worked, efficiency_pct, operator_name, status, hold_reason, note, entered_at)
- qc_records(id, job_id, qc_start_date, qc_end_date, qa_passed, labels_passed, labels_rejected, rejection_reason, reprint_required, qc_by, note, entered_at)
- dispatch_records(id, job_id, dispatch_date, courier_name, tracking_no, box_count, weight_kg, dispatched_by, note, entered_at)
- closure_records(id, job_id, invoice_no, payment_date, payment_confirmed, closed_by, closing_note, entered_at)
- change_logs(id, job_id, planner, field, old_value, new_value, reason, impact, timestamp)
- machine_master(id, name, speed_per_shift, unit, min_colours, max_colours, is_active)
- daily_targets(id, machine_id, date, shift_hours, effective_metres, set_by, entered_at)

Status values: 'In Queue', 'Production In Progress', 'Production Hold', 'Production Completed', 'QC In Progress', 'QC Completed', 'Dispatched', 'Closed'
Risk is computed: confirmed_date vs predicted_date — use confirmed_date > predicted_date to find delayed jobs.
Today (IST): {today}

Rules:
- Output ONLY the raw SQL query — no explanation, no markdown, no backticks
- Only SELECT statements are allowed
- For date comparisons use date('now') or the literal date '{today}'
- LIMIT 50 unless the user asks for all
"""

ANALYST_PROMPT = """You are a Chromaprint manufacturing assistant.
You are given a user question and the results retrieved from the live production database.
Provide a clear, concise, friendly response based on the data.
- Use bullet points when listing multiple items
- Format numbers (metres, quantities) with commas
- If the data is empty, say so and suggest what might be wrong
- Keep responses to 4-6 sentences max unless listing many items
"""


def _groq_call(system: str, user_content: str, max_tokens: int = 600) -> str:
    if not GROQ_API_KEY:
        raise HTTPException(status_code=502, detail="GROQ_API_KEY not set in .env")
    try:
        response = completion(
            model="groq/llama-3.3-70b-versatile",
            messages=[
                {"role": "system", "content": system},
                {"role": "user",   "content": user_content},
            ],
            max_tokens=max_tokens,
        )
        return response.choices[0].message.content.strip()
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"AI error: {str(e)}")


class ChatMsg(BaseModel):
    role:    str
    content: str

class ChatRequest(BaseModel):
    messages: List[ChatMsg]


@app.get("/chat/test")
def chat_test():
    key = GROQ_API_KEY
    return {
        "key_loaded": bool(key),
        "key_preview": f"{key[:8]}...{key[-4:]}" if key else "EMPTY",
        "model": GROQ_MODEL,
    }


@app.post("/chat")
def chat_endpoint(req: ChatRequest, user: dict = Depends(get_user), db: Session = Depends(get_db)):
    from sqlalchemy import text as sa_text

    user_question = next((m.content for m in reversed(req.messages) if m.role == "user"), None)
    if not user_question:
        raise HTTPException(status_code=400, detail="No user message found")

    today = datetime.now(IST).strftime("%Y-%m-%d")

    # ── Agent 1: SQL Writer ────────────────────────────────────────────────────
    raw_sql = _groq_call(SQL_WRITER_PROMPT.format(today=today), user_question, max_tokens=300)
    print(raw_sql)

    # Strip any markdown the model may have added
    sql = raw_sql.strip().strip("`").strip()
    for prefix in ("sql\n", "sqlite\n", "SQL\n"):
        if sql.lower().startswith(prefix.lower()):
            sql = sql[len(prefix):].strip()

    # Safety: SELECT only
    if not sql.upper().lstrip().startswith("SELECT"):
        sql_result = {"error": "Model did not return a SELECT query", "sql": sql, "rows": []}
    else:
        try:
            result  = db.execute(sa_text(sql))
            columns = list(result.keys())
            rows    = result.fetchmany(50)
            sql_result = {
                "columns":   columns,
                "rows":      [dict(zip(columns, row)) for row in rows],
                "row_count": len(rows),
            }
        except Exception as e:
            sql_result = {"error": str(e), "sql": sql, "rows": []}

    # ── Agent 2: Analyst ───────────────────────────────────────────────────────
    analyst_input = (
        f"User question: {user_question}\n\n"
        f"SQL used: {sql}\n\n"
        f"Data from database:\n{json.dumps(sql_result, indent=2, default=str)}"
    )
    reply = _groq_call(ANALYST_PROMPT, analyst_input, max_tokens=600)

    return {"reply": reply, "sql": sql, "rows": sql_result.get("row_count", 0)}


@app.get("/health")
def health():
    return {"status":"ok","db":"sqlite","server_ist":now_ist(),"service":"Chromaprint v6"}

@app.get("/me")
def whoami(user: dict = Depends(get_user)):
    return {"name":user["name"],"role":user["role"],"logged_in_at":now_ist()}

# ── Job Card Split Support ─────────────────────────────────────────────────────

class SplitRequest(BaseModel):
    po_no:          str
    split_qty:      int          # qty for this split job card
    order_date:     str
    shift_hours:    int   = 8
    excess_pct:     float = 5.0
    pre_prod_days:  int   = 2
    post_prod_days: int   = 2
    machine_id:     Optional[str] = None


@app.get("/erp/orders/{po_no}/splits")
def get_split_status(po_no: str, db: Session = Depends(get_db)):
    """Show original order qty, already confirmed splits, and remaining qty."""
    erp = db.query(ERPOrder).filter(ERPOrder.po_no == po_no).first()
    if not erp:
        raise HTTPException(status_code=404, detail="PO not found")

    splits = db.query(JobCard).filter(JobCard.po_no == po_no).all()
    confirmed_qty = sum(j.order_qty for j in splits)
    remaining_qty = erp.order_qty - confirmed_qty

    return {
        "po_no":          erp.po_no,
        "customer":       erp.customer,
        "label_type":     erp.label_type,
        "total_order_qty":erp.order_qty,
        "confirmed_qty":  confirmed_qty,
        "remaining_qty":  remaining_qty,
        "splits":         [{"job_id": j.id, "order_qty": j.order_qty,
                            "status": j.status, "confirmed_date": j.confirmed_date}
                           for j in splits],
        "is_complete":    remaining_qty <= 0,
    }


@app.get("/erp/orders/{po_no}/splits")
def get_split_status(po_no: str, db: Session = Depends(get_db)):
    """Show original order qty, already confirmed splits, and remaining qty."""
    erp = db.query(ERPOrder).filter(ERPOrder.po_no == po_no).first()
    if not erp:
        raise HTTPException(status_code=404, detail="PO not found")
    splits        = db.query(JobCard).filter(JobCard.po_no == po_no).all()
    confirmed_qty = sum(j.order_qty for j in splits)
    remaining_qty = erp.order_qty - confirmed_qty
    return {
        "po_no":           erp.po_no,
        "customer":        erp.customer,
        "label_type":      erp.label_type,
        "total_order_qty": erp.order_qty,
        "confirmed_qty":   confirmed_qty,
        "remaining_qty":   max(0, remaining_qty),
        "split_count":     len(splits),
        "splits": [{"job_id": j.id, "split_part": j.split_part,
                    "order_qty": j.order_qty, "status": j.status,
                    "confirmed_date": j.confirmed_date, "machine_name": j.machine_name}
                   for j in splits],
        "is_complete": remaining_qty <= 0,
    }