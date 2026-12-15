"""Run with python -m streamlit run app.py."""

from pathlib import Path

import streamlit as st
import streamlit.components.v1 as components

from decisionflow.data import LAST_MONTH
from decisionflow.desk import available, compare_teams, view
from decisionflow.export import save_csv
from decisionflow.models import DESK_MODELS
from decisionflow.policies import JOINT, POLICIES, TOP

BASE = Path(__file__).parent
st.set_page_config(
    page_title="Compare · DecisionFlow",
    page_icon="🔀",
    layout="wide",
    initial_sidebar_state="collapsed",
)
st.markdown(
    """<style>
header, [data-testid="stToolbar"], [data-testid="stDecoration"], footer, #MainMenu {display:none!important}
.stMainBlockContainer, .block-container {padding:0!important; max-width:100%!important}
[data-testid="stVerticalBlock"]{gap:0!important}
[data-testid="stElementContainer"]:has(iframe){line-height:0}
iframe{border:0;display:block;height:100dvh!important;max-height:100dvh!important}
[data-testid="stMain"]{overflow:hidden!important}
.stApp{background:#f6f7f8}
</style>""",
    unsafe_allow_html=True,
)

desk = components.declare_component("review_desk", path=str(BASE / "desk"))
choices = available(BASE)
params = st.session_state.get("desk_params", {})
team = params.get("team", "Specialized")
if team not in choices:
    team = "Specialized"
path, _ = choices[team]


@st.cache_data(show_spinner=False, max_entries=24)
def cached(forecast_path, cohort, **settings):
    """Invalidate the local view when the same run folder is regenerated."""
    result = view(forecast_path, None, **settings)
    result["teamComparison"] = compare_teams([file for file, _ in cohort], result)
    return result


policy = params.get("policy", JOINT)
base = params.get("baseline", TOP)
if policy not in POLICIES or base not in POLICIES:
    st.stop()
prices = [max(0, min(1000, float(x))) for x in params.get("prices", [100, 10, 1])]
first = min(LAST_MONTH, max(1, int(params.get("month", 5))))
last = min(LAST_MONTH, max(first, int(params.get("endMonth", LAST_MONTH))))
model = params.get("model", "auto")
data = cached(
    path,
    tuple((file, file.stat().st_mtime_ns) for file, _ in choices.values()),
    risk_model=model if model in DESK_MODELS else "auto",
    budget=min(40, max(0, int(params.get("budget", 10)))),
    prices=prices,
    offline=min(4, max(-1, int(params.get("offline", -1)))),
    half=bool(params.get("half", False)),
    policy=policy,
    baseline=base,
    # The desk shows the forecast and the matched replay together.
    # view() freezes the policy and curves before it reads any test outcomes.
    show=True,
    with_history=True,
    month=first,
    end_month=last,
)
response = desk(
    data=data,
    teams=list(choices),
    team=team,
    ack=params.get("id", ""),
    file=st.session_state.get("desk_export"),
    key="desk",
    default=None,
)
if response and response != params:
    st.session_state["desk_export"] = None
    if response.get("export"):
        try:
            st.session_state["desk_export"] = save_csv(
                BASE / "runs/exports", data, team, response["export"]
            )
        except (KeyError, OSError, TypeError, ValueError) as exc:
            st.session_state["desk_export"] = {"error": str(exc)}
    st.session_state["desk_params"] = response
    st.rerun()
