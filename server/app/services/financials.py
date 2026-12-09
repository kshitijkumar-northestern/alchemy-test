"""Financial statements from yfinance, scored against Soros-style checks."""

import logging

import pandas as pd
import yfinance as yf

from ..market.statements import REVENUE_ITEMS, first_statement
from ..utils.serialization import to_native

logger = logging.getLogger(__name__)

STATEMENT_YEARS = 4


def _cell(df: pd.DataFrame, key: str, col: int = 0):
    """A statement value as a native number: 0 when blank, None when the line item is missing."""
    try:
        if col < len(df.columns):
            v = df.loc[key, df.columns[col]]
            if pd.isna(v):
                return 0
            return to_native(v)
    except KeyError:
        pass
    return None


def _first_cell(df: pd.DataFrame, *keys: str):
    """The first of several line items with a non-zero value, else whatever the first one holds."""
    for key in keys:
        value = _cell(df, key)
        if value:
            return value
    return _cell(df, keys[0])


def _ratio(num, den):
    if isinstance(num, (int, float)) and isinstance(den, (int, float)) and den != 0:
        return num / den
    return None


def _fmt(val, pct=False):
    if val is None:
        return "N/A"
    try:
        return f"{float(val):.2%}" if pct else f"{float(val):,.2f}"
    except (ValueError, TypeError):
        return "N/A"


def _check(val, op, thresh):
    if not isinstance(val, (int, float)) or isinstance(val, bool):
        return None
    try:
        if op == ">=":
            return bool(val >= thresh)
        if op == "<=":
            return bool(val <= thresh)
        return bool(val < thresh)
    except Exception:
        return None


def _statement_rows(df: pd.DataFrame, years=STATEMENT_YEARS):
    try:
        if df is None or df.empty:
            return []
        sub = df.iloc[:, :years].fillna("N/A")
        # Handle both Timestamp columns and plain strings
        try:
            sub.columns = sub.columns.strftime("%Y-%m-%d")
        except AttributeError:
            sub.columns = [str(c)[:10] for c in sub.columns]
        rows = sub.reset_index().rename(columns={"index": "Item"}).to_dict(orient="records")
        # Coerce every cell to a JSON-safe scalar
        return [{k: (to_native(v) if v != "N/A" else "N/A") for k, v in r.items()} for r in rows]
    except Exception as exc:
        logger.warning("Statement conversion failed: %s", exc)
        return []


def demo_financials(symbol: str) -> dict:
    """Fallback when yfinance is rate-limited or returns empty data."""
    years = ["2024-09-30", "2023-09-30", "2022-09-30", "2021-09-30"]
    rev = [391035_000_000, 383285_000_000, 394328_000_000, 365817_000_000]
    gp = [180683_000_000, 169148_000_000, 170782_000_000, 152836_000_000]
    oi = [123216_000_000, 114301_000_000, 119437_000_000, 108949_000_000]
    ni = [93736_000_000, 96995_000_000, 99803_000_000, 94680_000_000]
    inc_rows = [
        {"Item": "Total Revenue", **{y: rev[i] for i, y in enumerate(years)}},
        {"Item": "Gross Profit", **{y: gp[i] for i, y in enumerate(years)}},
        {"Item": "Operating Income", **{y: oi[i] for i, y in enumerate(years)}},
        {"Item": "Net Income", **{y: ni[i] for i, y in enumerate(years)}},
    ]
    bal_rows = [
        {"Item": "Cash And Cash Equivalents", **{y: 50_000_000_000 for y in years}},
        {"Item": "Current Debt", **{y: 20_000_000_000 for y in years}},
        {"Item": "Total Liabilities Net Minority Interest", **{y: 300_000_000_000 for y in years}},
        {"Item": "Total Equity Gross Minority Interest", **{y: 70_000_000_000 for y in years}},
    ]
    cf_rows = [
        {"Item": "Capital Expenditure", **{y: -10_000_000_000 for y in years}},
    ]
    ratios = [
        {"name": "Gross Margin (resilience)", "value": "46.21%", "rule": "> 40%", "meets": True},
        {"name": "Operating Margin", "value": "31.51%", "rule": "> 20%", "meets": True},
        {"name": "Net Margin (profit capture)", "value": "23.97%", "rule": "> 20%", "meets": True},
        {"name": "Debt to Equity (leverage)", "value": "4.29", "rule": "< 1.00", "meets": False},
        {
            "name": "Cash vs Current Debt (liquidity)",
            "value": "Cash > Debt",
            "rule": "Cash > Debt",
            "meets": True,
        },
        {"name": "CapEx / Net Income (cash demands)", "value": "10.67%", "rule": "< 25%", "meets": True},
    ]
    return {
        "symbol": symbol,
        "ratios": ratios,
        "incomeStatement": inc_rows,
        "balanceSheet": bal_rows,
        "cashFlow": cf_rows,
        "demoData": True,
    }


def get_financials(symbol: str) -> dict:
    try:
        stock = yf.Ticker(symbol)
        inc = first_statement(stock, "financials", "income_stmt", "get_income_stmt")
        bal = first_statement(stock, "balance_sheet", "get_balance_sheet")
        cf = first_statement(stock, "cashflow", "get_cashflow")

        if inc.empty or bal.empty:
            logger.warning("%s: yfinance returned empty statements, serving demo data", symbol)
            return demo_financials(symbol)

        gp = _cell(inc, "Gross Profit")
        rev = _first_cell(inc, *REVENUE_ITEMS)
        sga = _cell(inc, "Selling General And Administration")
        rd = _cell(inc, "Research And Development")
        dep = _cell(inc, "Reconciled Depreciation")
        intx = _cell(inc, "Interest Expense")
        oi = _cell(inc, "Operating Income")
        ni = _cell(inc, "Net Income")
        cash = _cell(bal, "Cash And Cash Equivalents")
        cdebt = _cell(bal, "Current Debt")
        tl = _cell(bal, "Total Liabilities Net Minority Interest")
        te = _cell(bal, "Total Equity Gross Minority Interest")
        capex = _cell(cf, "Capital Expenditure")

        ratios = [
            {
                "name": "Gross Margin (resilience)",
                "value": _fmt(_ratio(gp, rev), pct=True),
                "rule": "> 40%",
                "meets": _check(_ratio(gp, rev), ">=", 0.40),
            },
            {
                "name": "SG&A / Gross Profit (cost discipline)",
                "value": _fmt(_ratio(sga, gp), pct=True),
                "rule": "< 30%",
                "meets": _check(_ratio(sga, gp), "<=", 0.30),
            },
            {
                "name": "R&D / Gross Profit (innovation spend)",
                "value": _fmt(_ratio(rd, gp), pct=True),
                "rule": "< 30%",
                "meets": _check(_ratio(rd, gp), "<=", 0.30),
            },
            {
                "name": "Depreciation / Gross Profit (asset intensity)",
                "value": _fmt(_ratio(dep, gp), pct=True),
                "rule": "< 10%",
                "meets": _check(_ratio(dep, gp), "<=", 0.10),
            },
            {
                "name": "Interest Exp / Operating Income (debt burden)",
                "value": _fmt(_ratio(intx, oi), pct=True),
                "rule": "< 15%",
                "meets": _check(_ratio(intx, oi), "<=", 0.15),
            },
            {
                "name": "Net Margin (profit capture)",
                "value": _fmt(_ratio(ni, rev), pct=True),
                "rule": "> 20%",
                "meets": _check(_ratio(ni, rev), ">=", 0.20),
            },
            {
                "name": "Debt to Equity (leverage)",
                "value": _fmt(_ratio(tl, te)),
                "rule": "< 1.00",
                "meets": _check(_ratio(tl, te), "<", 1.00),
            },
        ]

        cash_ok = None
        if isinstance(cash, (int, float)) and isinstance(cdebt, (int, float)):
            cash_ok = bool(cash > cdebt)
        ratios.append(
            {
                "name": "Cash vs Current Debt (liquidity)",
                "value": "Cash > Debt" if cash_ok else ("Debt >= Cash" if cash_ok is False else "N/A"),
                "rule": "Cash > Debt",
                "meets": cash_ok,
            }
        )

        cx = _ratio(abs(capex) if isinstance(capex, (int, float)) else None, ni)
        ratios.append(
            {
                "name": "CapEx / Net Income (cash demands)",
                "value": _fmt(cx, pct=True),
                "rule": "< 25%",
                "meets": _check(cx, "<", 0.25),
            }
        )

        return {
            "symbol": symbol,
            "ratios": ratios,
            "incomeStatement": _statement_rows(inc),
            "balanceSheet": _statement_rows(bal),
            "cashFlow": _statement_rows(cf) if not cf.empty else [],
        }
    except Exception:
        # Fall back to demo data rather than failing the page
        logger.exception("%s: financials failed, serving demo data", symbol)
        return demo_financials(symbol)
