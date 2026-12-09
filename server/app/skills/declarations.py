"""What Gemini sees of each skill: a name, a description, and its parameters as JSON Schema."""

from ..market.pairs_model import DESCRIPTION as PAIRS_MODEL


def _params(properties: dict, required: list[str]) -> dict:
    return {"type": "object", "properties": properties, "required": required}


def _text(description: str) -> dict:
    return {"type": "string", "description": description}


def _number(description: str) -> dict:
    return {"type": "number", "description": description}


DECLARATIONS = [
    {
        "name": "get_market_snapshot",
        "description": (
            "Fetch real-time market data for a stock ticker: latest price, "
            "20-day and 50-day moving averages, 6-month range, and annualized volatility."
        ),
        "parameters": _params({"ticker": _text("Stock ticker symbol, e.g. AAPL, TSLA, NVDA")}, ["ticker"]),
    },
    {
        "name": "analyze_financials",
        "description": (
            "Analyze a company's key financial ratios through a Soros-style "
            "fundamental lens: gross margin, net margin, debt-to-equity, and more."
        ),
        "parameters": _params({"symbol": _text("Stock ticker symbol, e.g. AAPL, MSFT, GOOGL")}, ["symbol"]),
    },
    {
        "name": "run_pairs_backtest",
        "description": (
            "Run the app's pairs-trading model, the same one as its Pairs page, on two tickers: an "
            "Engle-Granger cointegration test on raw prices, the hedge ratio, the latest z-score, the "
            "model's position at the last close, the trade count, and the backtest's cumulative return. "
            f"ticker1 is y and ticker2 is X, the hedge leg. The model: {PAIRS_MODEL}."
        ),
        "parameters": _params(
            {
                "ticker1": _text("First ticker, the y leg, e.g. BTC-USD"),
                "ticker2": _text("Second ticker, the X (hedge) leg, e.g. GC=F"),
                "period": _text(
                    "Lookback period: '1y' or '2y'. Defaults to '1y'. Ignored when either date is given."
                ),
                "start_date": _text("Optional backtest start date, YYYY-MM-DD"),
                "end_date": _text("Optional backtest end date, YYYY-MM-DD, exclusive. Defaults to today."),
            },
            ["ticker1", "ticker2"],
        ),
    },
    {
        "name": "calculate_position_size",
        "description": (
            "Calculate a Soros-style position size using the Kelly criterion and "
            "asymmetric risk management. Returns recommended allocation, Kelly fraction, "
            "and maximum risk-adjusted loss."
        ),
        "parameters": _params(
            {
                "portfolio_value": _number("Total portfolio value in dollars"),
                "conviction": _number(
                    "Conviction level from 0.0 (no conviction) to 1.0 (maximum). "
                    "Soros famously sized positions according to conviction."
                ),
                "stop_loss_pct": _number("Stop-loss as a decimal, e.g. 0.05 means 5% below entry"),
            },
            ["portfolio_value", "conviction", "stop_loss_pct"],
        ),
    },
    {
        "name": "assess_reflexivity",
        "description": (
            "Score a stock's reflexivity based on Soros's core theory: "
            "whether market price momentum is diverging from earnings fundamentals, "
            "creating a self-reinforcing or self-correcting dynamic."
        ),
        "parameters": _params({"ticker": _text("Stock ticker symbol, e.g. TSLA, NVDA, AMZN")}, ["ticker"]),
    },
]
