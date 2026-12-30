"""Cron expressions for the Cron Jobs tool: parse them, describe them in plain English and list the next run times.

Five fields (minute, hour, day of month, month, day of week) with `*`, lists, ranges, steps and month or day names,
plus the @hourly, @daily, @weekly, @monthly and @yearly macros. Day of month and day of week combine like Vixie
cron: when both are restricted (neither starts with `*`), a day matches if either one does.

Times are wall-clock times in the job's timezone. A time that a daylight-saving jump skips does not run, and a time
that happens twice when the clocks go back runs once, the first time.
"""
import os
import re
import shutil
import subprocess
import threading
from collections import deque
from datetime import datetime, timedelta, timezone

MAX_EXPRESSION = 120
MAX_PREVIEW = 10
# How far ahead to search for the next run: an expression such as "0 0 30 2 *" never matches.
HORIZON_DAYS = 366 * 5
MACROS = {
    "@yearly": "0 0 1 1 *", "@annually": "0 0 1 1 *", "@monthly": "0 0 1 * *", "@weekly": "0 0 * * 0",
    "@daily": "0 0 * * *", "@midnight": "0 0 * * *", "@hourly": "0 * * * *",
}
MONTH_NAMES = ("JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC")
DAY_NAMES = ("SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT")
MONTH_LABELS = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
                "November", "December")
DAY_LABELS = ("Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday")
# (label, lowest, highest, names whose index + lowest is the value)
FIELDS = (("minute", 0, 59, None), ("hour", 0, 23, None), ("day of month", 1, 31, None),
          ("month", 1, 12, MONTH_NAMES), ("day of week", 0, 7, DAY_NAMES))
TIMEZONE_RE = re.compile(r"^[A-Za-z][A-Za-z0-9_+\-]*(?:/[A-Za-z0-9_+\-]+){0,2}$")


class CronError(ValueError):
    """An invalid cron expression or timezone; the message is safe to show to the user."""


class Schedule:
    """A parsed expression: the allowed values of each field and whether the two day fields are unrestricted."""

    def __init__(self, expression, fields, day_any, weekday_any):
        self.expression = expression
        self.minutes, self.hours, self.days, self.months, self.weekdays = fields
        self.day_any = day_any
        self.weekday_any = weekday_any

    def day_matches(self, moment):
        in_month = moment.day in self.days
        # Python: Monday is 0; cron: Sunday is 0.
        in_week = (moment.weekday() + 1) % 7 in self.weekdays
        if self.day_any or self.weekday_any:
            return in_month and in_week
        return in_month or in_week


def _value(text, low, high, names, label):
    if names and text.upper() in names:
        return names.index(text.upper()) + low
    if not text.isdigit():
        raise CronError(f"“{text}” is not a valid {label}.")
    number = int(text)
    if not low <= number <= high:
        raise CronError(f"The {label} must be between {low} and {high}, not {number}.")
    return number


def _parse_field(text, low, high, names, label):
    values = set()
    for part in text.split(","):
        if not part:
            raise CronError(f"The {label} field has an empty list item.")
        base, _, step_text = part.partition("/")
        step = 1
        if step_text or part.endswith("/"):
            if not step_text.isdigit() or not 1 <= int(step_text) <= high + 1:
                raise CronError(f"“{part}” has an invalid step in the {label} field.")
            step = int(step_text)
        if base == "*":
            start, end = low, high
        elif "-" in base:
            first, _, last = base.partition("-")
            start, end = _value(first, low, high, names, label), _value(last, low, high, names, label)
            if start > end:
                raise CronError(f"The range “{base}” in the {label} field runs backwards.")
        else:
            start = _value(base, low, high, names, label)
            end = high if step_text else start
        values.update(range(start, end + 1, step))
    return values


def parse(expression):
    """Returns a Schedule, or raises CronError with a message for the user."""
    if not isinstance(expression, str):
        raise CronError("Enter a cron expression.")
    text = " ".join(expression.split())
    if not text:
        raise CronError("Enter a cron expression.")
    if len(text) > MAX_EXPRESSION:
        raise CronError(f"A cron expression is at most {MAX_EXPRESSION} characters.")
    lowered = text.lower()
    if lowered.startswith("@"):
        if lowered == "@reboot":
            raise CronError("@reboot is not supported; use “Run once after a restart” instead.")
        if lowered not in MACROS:
            raise CronError(f"Unknown shortcut “{text}”. Use @hourly, @daily, @weekly, @monthly or @yearly.")
        text = lowered
        parts = MACROS[lowered].split()
    else:
        parts = text.split(" ")
        if len(parts) != 5:
            raise CronError("A cron expression has five fields: minute, hour, day of month, month and day of week.")
    fields = []
    for part, (label, low, high, names) in zip(parts, FIELDS):
        values = _parse_field(part, low, high, names, label)
        if label == "day of week" and 7 in values:
            values = (values - {7}) | {0}
        fields.append(frozenset(values))
    return Schedule(text, fields, parts[2].startswith("*"), parts[4].startswith("*"))


def get_zone(name):
    """The tzinfo for an IANA zone name such as "Asia/Kolkata"; "UTC" always works, even without tz data."""
    if name in ("", "UTC", "Etc/UTC", "Z"):
        return timezone.utc
    if not isinstance(name, str) or len(name) > 64 or not TIMEZONE_RE.fullmatch(name):
        raise CronError("Choose a timezone from the list.")
    try:
        from zoneinfo import ZoneInfo
        return ZoneInfo(name)
    except (ImportError, ValueError, KeyError, OSError):
        raise CronError(f"The timezone “{name}” is not known on this device.") from None


def _to_utc(naive, zone):
    """The UTC time of a local wall-clock time, or None when the clocks skip it (daylight-saving gap)."""
    aware = naive.replace(tzinfo=zone, fold=0)
    back = aware.astimezone(timezone.utc).astimezone(zone).replace(tzinfo=None, fold=0)
    return aware.astimezone(timezone.utc) if back == naive.replace(fold=0) else None


def _next_in(values, current):
    later = [value for value in values if value > current]
    return min(later) if later else None


def next_times(schedule, zone, after, count=1):
    """The next `count` run times strictly after the aware datetime `after`, as aware UTC datetimes."""
    if isinstance(schedule, str):
        schedule = parse(schedule)
    local = after.astimezone(zone).replace(tzinfo=None, second=0, microsecond=0, fold=0) + timedelta(minutes=1)
    limit = local + timedelta(days=HORIZON_DAYS)
    found = []
    while len(found) < count and local < limit:
        if local.month not in schedule.months:
            year, month = (local.year + 1, 1) if local.month == 12 else (local.year, local.month + 1)
            local = datetime(year, month, 1)
        elif not schedule.day_matches(local):
            local = datetime(local.year, local.month, local.day) + timedelta(days=1)
        elif local.hour not in schedule.hours:
            local = local.replace(minute=0) + timedelta(hours=1)
        elif local.minute not in schedule.minutes:
            minute = _next_in(schedule.minutes, local.minute)
            local = local.replace(minute=minute) if minute is not None else local.replace(minute=0) + timedelta(hours=1)
        else:
            moment = _to_utc(local, zone)
            if moment is not None and moment > after and (not found or moment > found[-1]):
                found.append(moment)
            local += timedelta(minutes=1)
    return found


def missed_times(schedule, zone, since, until, keep=1, cap=1000):
    """(count, the latest `keep` times) of the run times in (since, until], scanning at most `cap` of them."""
    count, cursor, latest = 0, since, deque(maxlen=max(0, keep))
    while count < cap:
        upcoming = next_times(schedule, zone, cursor, 1)
        if not upcoming or upcoming[0] > until:
            break
        count += 1
        cursor = upcoming[0]
        latest.append(cursor)
    return count, list(latest)


def missed_count(schedule, zone, since, until, cap=1000):
    """How many run times fell in (since, until], counting at most `cap`."""
    return missed_times(schedule, zone, since, until, keep=0, cap=cap)[0]


# ---- Plain-English descriptions -------------------------------------------------------------------------------------

def _step(values, low, high):
    """n when the values are exactly every n-th value from `low` (n > 1), else None."""
    ordered = sorted(values)
    if len(ordered) < 2 or ordered[0] != low:
        return None
    step = ordered[1] - ordered[0]
    if step > 1 and ordered == list(range(low, high + 1, step)):
        return step
    return None


def _runs(values):
    """Consecutive runs, e.g. {1,2,3,5} -> [(1,3),(5,5)]."""
    ordered, runs = sorted(values), []
    for value in ordered:
        if runs and value == runs[-1][1] + 1:
            runs[-1] = (runs[-1][0], value)
        else:
            runs.append((value, value))
    return runs


def _join(items):
    items = list(items)
    if len(items) <= 1:
        return "".join(items)
    return ", ".join(items[:-1]) + " and " + items[-1]


def _list_phrase(values, label):
    parts = []
    for start, end in _runs(values):
        if end - start >= 2:
            parts.append(f"{label(start)} to {label(end)}")
        else:
            parts.extend(label(value) for value in range(start, end + 1))
    return _join(parts)


def _clock(hour, minute):
    return f"{hour:02d}:{minute:02d}"


def _clock_times(schedule):
    """True when the expression runs at a few fixed clock times a day (then "every day" is worth saying)."""
    return len(schedule.minutes) * len(schedule.hours) <= 6


def _time_phrase(schedule):
    minutes, hours = schedule.minutes, schedule.hours
    all_minutes, all_hours = len(minutes) == 60, len(hours) == 24
    minute_step, hour_step = _step(minutes, 0, 59), _step(hours, 0, 23)
    hour_runs = _runs(hours)
    hour_window = (f" from {_clock(hour_runs[0][0], 0)} to {_clock(hour_runs[0][1], 59)}"
                   if len(hour_runs) == 1 and not all_hours else "")
    if all_minutes:
        if all_hours:
            return "every minute"
        if hour_window:
            return "every minute" + hour_window
        return f"every minute during hours {_list_phrase(hours, str)}"
    if minute_step:
        if all_hours:
            return f"every {minute_step} minutes"
        if hour_window:
            return f"every {minute_step} minutes{hour_window}"
    if len(minutes) == 1:
        (minute,) = minutes
        if all_hours:
            return "every hour" if minute == 0 else f"every hour at :{minute:02d}"
        if hour_step:
            return f"every {hour_step} hours" + (f" at :{minute:02d}" if minute else "")
    if _clock_times(schedule):
        return "at " + _join(_clock(hour, minute) for hour in sorted(hours) for minute in sorted(minutes))
    plural = "s" if len(minutes) > 1 else ""
    minute_text = f"every {minute_step} minutes" if minute_step else f"at minute{plural} {_list_phrase(minutes, str)}"
    if all_hours:
        return minute_text + " past every hour"
    hour_text = f"every {hour_step} hours" if hour_step else f"hour{'s' if len(hours) > 1 else ''} {_list_phrase(hours, str)}"
    return f"{minute_text} past {hour_text}"


def _ordinal(number):
    suffix = "th" if 10 <= number % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(number % 10, "th")
    return f"{number}{suffix}"


def _weekday_names(weekdays):
    if weekdays == {1, 2, 3, 4, 5}:
        return "weekdays"
    if weekdays == {0, 6}:
        return "weekends"
    # Monday first, so "Monday to Friday" reads naturally; Sunday (0) sorts last as 7.
    return _list_phrase({7 if day == 0 else day for day in weekdays}, lambda day: DAY_LABELS[day % 7])


def _day_phrase(schedule):
    days_limited, week_limited = len(schedule.days) < 31, len(schedule.weekdays) < 7
    week_text = _weekday_names(schedule.weekdays)
    if days_limited:
        step = _step(schedule.days, 1, 31)
        month_text = (f"on every {_ordinal(step)} day of the month" if step else
                      f"on day{'s' if len(schedule.days) > 1 else ''} {_list_phrase(schedule.days, str)} of the month")
    if days_limited and week_limited:
        # Vixie cron: when either day field starts with "*", a day must match both fields.
        if schedule.day_any or schedule.weekday_any:
            return f"{month_text}, only on {week_text}"
        return f"{month_text} or on {week_text}"
    if days_limited:
        return month_text
    if week_limited:
        return "on " + week_text
    return "every day" if _clock_times(schedule) else ""


def describe(expression):
    """A short English sentence such as "At 09:00 on weekdays" or "Every 15 minutes"."""
    schedule = parse(expression) if isinstance(expression, str) else expression
    parts = [_time_phrase(schedule), _day_phrase(schedule)]
    if len(schedule.months) < 12:
        parts.append("in " + _list_phrase(schedule.months, lambda month: MONTH_LABELS[month - 1]))
    text = " ".join(part for part in parts if part)
    return text[:1].upper() + text[1:]


# ---- Timezones ------------------------------------------------------------------------------------------------------

_ZONES = {"list": None, "server": None}
_ZONES_LOCK = threading.Lock()


def available_timezones():
    """Sorted IANA zone names this device knows (cached). Only UTC when the device has no tz database."""
    with _ZONES_LOCK:
        if _ZONES["list"] is None:
            try:
                import zoneinfo
                names = {name for name in zoneinfo.available_timezones() if TIMEZONE_RE.fullmatch(name)}
            except (ImportError, OSError, ValueError):
                names = set()
            names.add("UTC")
            _ZONES["list"] = sorted(names)
        return list(_ZONES["list"])


def _android_zone():
    getprop = shutil.which("getprop")
    if not getprop:
        return ""
    try:
        return subprocess.run([getprop, "persist.sys.timezone"], capture_output=True, text=True, timeout=2,
                              check=False).stdout.strip()
    except (OSError, subprocess.SubprocessError):
        return ""


def server_timezone():
    """This device's zone name (TZ, /etc/localtime, then Android's setting); UTC when none can be found."""
    with _ZONES_LOCK:
        if _ZONES["server"] is not None:
            return _ZONES["server"]
    candidates = [os.environ.get("TZ", "").lstrip(":")]
    try:
        target = os.path.realpath("/etc/localtime")
        if "zoneinfo/" in target:
            candidates.append(target.split("zoneinfo/", 1)[1])
    except OSError:
        pass
    candidates.append(_android_zone())
    zone = "UTC"
    for name in candidates:
        if not name:
            continue
        try:
            get_zone(name)
        except CronError:
            continue
        zone = "UTC" if name in ("Etc/UTC", "Z") else name
        break
    with _ZONES_LOCK:
        _ZONES["server"] = zone
    return zone
