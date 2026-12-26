"""Combined B.4 scenarios use the existing real API/database/browser harness."""

import pytest

from tests.test_sync_browser import run_browser

pytestmark = pytest.mark.postgres


def test_portable_restore(settings, admin_engine, signed_token, clock):
    run_browser(
        settings, admin_engine, signed_token, clock, "chromium", "portable.mjs", timeout=200
    )


def test_short_queue_profile(settings, admin_engine, signed_token, clock):
    run_browser(settings, admin_engine, signed_token, clock, "webkit", "queue.mjs", timeout=240)


def test_activity_receipt_restarts(settings, admin_engine, signed_token, clock):
    run_browser(settings, admin_engine, signed_token, clock, "chromium", "credit.mjs", timeout=240)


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
