"""Combined B.4 scenarios use the existing real API/database/browser harness."""

import pytest

from tests.test_sync_browser import run_browser

pytestmark = pytest.mark.postgres


@pytest.mark.parametrize("browser_engine", ["chromium", "firefox", "webkit"])
@pytest.mark.parametrize("suite", ["acceptance", "recovery", "conflicts", "limits"])
def test_combined_acceptance(settings, admin_engine, signed_token, clock, browser_engine, suite):
    run_browser(
        settings,
        admin_engine,
        signed_token,
        clock,
        browser_engine,
        script=f"{suite}.mjs",
        timeout=2400,
    )
