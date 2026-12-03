# backend/helpers.py

from backend.constants import LOCALES


def get_next_locale(current_locale=None):
    """Return the locale after `current_locale` in LOCALES (wraps around)."""
    locales = list(LOCALES.keys())
    if current_locale not in locales:
        return locales[0]
    return locales[(locales.index(current_locale) + 1) % len(locales)]