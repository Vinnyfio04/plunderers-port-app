"""Evidence-based explanation and current-context checks, independent of a model."""
from datetime import datetime, timedelta, timezone
import hashlib
import json

STRATEGY_VERSION = 'sma-long-only-v1'
DECISION_TTL_SECONDS = 60


class DecisionSetupRequired(ValueError):
    def __init__(self, reason, message):
        super().__init__(message)
        self.detail = dict(code='decision_setup_required', reason=reason, message=message,
                           analyst_status='not_run', reviewer_status='not_run')


def sma_setup(indicators, cutoff, fast_id=None, slow_id=None):
    """Select the same pair as the strategy, then require two comparable values."""
    from backend.sma_engine import calculate_crossover
    sma = sorted((item for item in indicators if item['type'] == 'sma'),
                 key=lambda item: (item['settings']['window'], item['indicator_id']))
    if fast_id is not None or slow_id is not None:
        try:
            if isinstance(fast_id,bool) or isinstance(slow_id,bool):
                raise ValueError()
            ids = (int(fast_id), int(slow_id))
        except (ValueError,TypeError):
            raise DecisionSetupRequired('invalid_sma_pair','Select both a fast and a slow SMA for this chart.') from None
        pair = [next((item for item in sma if item['indicator_id'] == selected), None) for selected in ids]
        if any(item is None for item in pair) or pair[0]['settings']['window'] >= pair[1]['settings']['window']:
            raise DecisionSetupRequired('invalid_sma_pair','Select two saved SMAs for this chart with the fast length smaller than the slow length.')
    else:
        if len(sma) < 2 or sma[0]['settings']['window'] == sma[-1]['settings']['window']:
            raise DecisionSetupRequired('missing_sma_pair','Add two SMAs with different lengths for the selected symbol and timeframe, then select a completed candle.')
        pair = [sma[0],sma[-1]]
    crossover = calculate_crossover(pair,cutoff)
    if not crossover['available']:
        raise DecisionSetupRequired('insufficient_sma_history','The selected candle needs enough completed, fully covered history for both previous and current SMA values. Choose a later completed candle or shorter SMA lengths.')
    return pair,crossover


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True, separators=(',', ':'), allow_nan=False).encode()).hexdigest()


def canonical_evidence(value):
    """Canonicalize equivalent numeric representations without rounding prices."""
    if isinstance(value,dict):
        return {key:canonical_evidence(item) for key,item in value.items()}
    if isinstance(value,list):
        return [canonical_evidence(item) for item in value]
    if type(value) is float and value.is_integer():
        return int(value)
    return value


def evidence_digest(value):
    return digest(canonical_evidence(value))


def account_fingerprint(account):
    return digest({key: value for key, value in account.items() if key != 'observed_at'})


def evidence_explanation(snapshot, final_check, reasons):
    facts = final_check['facts']
    signal = facts['python_crossover']
    previous, current = signal.get('previous'), signal.get('current')
    evidence = [f"{snapshot['symbol']} {snapshot['interval']} through {snapshot['cutoff']} UTC."]
    if previous and current:
        evidence.append(f"Fast SMA {previous['fast']:.6f} → {current['fast']:.6f}; slow SMA "
                        f"{previous['slow']:.6f} → {current['slow']:.6f}. Crossover: {signal['signal']}.")
    else:
        evidence.append(signal.get('reason', 'Comparable completed SMA values are unavailable.'))
    evidence.append(f"Strategy account v{snapshot['strategy_account']['version']}: "
                    f"${facts['cash']:.2f} available, {facts['shares']} shares; "
                    f"configured entry {facts['quantity']} shares costs an estimated ${facts['estimated_cost_cents']/100:.2f}.")
    action = final_check.get('action') or 'unavailable'
    passed = final_check.get('passed') and not reasons
    summary = (f"{action.capitalize()} supported by the completed-candle strategy and reviewer checks."
               if passed else f"{action.capitalize()} proposal is not approved: " + ' '.join(reasons))
    if passed and action in ('sell','close'):
        evidence.append(f"Downward exit: close all {facts['shares']} held shares; proceeds are an estimate only.")
    if action in ('hold','wait'):
        evidence.append('No order is proposed; keep the existing position unchanged.' if action == 'hold' else 'No entry is proposed; remain flat.')
    return dict(summary=summary, evidence=evidence, reasons=list(reasons),
                basis='Application explanation from recorded facts and checks; not hidden model reasoning.',
                uncertainty=['A chart/strategy match does not establish future profitability.',
                             'Simulation uses stored last prices, not executable bid/ask quotes.'])


def current_validity(snapshot, account, now=None):
    now = now or datetime.now(timezone.utc)
    reasons = []
    if account is None or account_fingerprint(account) != snapshot.get('account_fingerprint'):
        reasons.append('strategy_account_changed')
    expires = datetime.fromisoformat(snapshot['expires_at'].replace('Z', '+00:00'))
    if now >= expires:
        reasons.append('assessment_expired')
    return dict(valid=not reasons, reasons=reasons, checked_at=now.isoformat(), expires_at=snapshot['expires_at'])


def execution_context(snapshot, market_context, latest_completed_cutoff, now=None):
    now = now or datetime.now(timezone.utc)
    reasons = ['feature_1_advisory_only']
    if snapshot['data_mode'] != 'live' or latest_completed_cutoff != snapshot['cutoff']:
        reasons.append('historical_or_replay_cutoff')
    if market_context.get('market', {}).get('status') != 'open':
        reasons.append('market_not_open')
    source = market_context.get('latest_source_time')
    try:
        age = (now - datetime.fromisoformat(source.replace('Z', '+00:00'))).total_seconds()
    except (AttributeError, TypeError, ValueError):
        age = None
    if age is None or not 0 <= age <= 60:
        reasons.append('source_stale_or_unknown')
    if market_context.get('feed_status') not in ('live','connected') or not market_context.get('latest_receipt_time'):
        reasons.append('live_receipt_unverified')
    if market_context.get('data_kind') == 'test':
        reasons.append('constructed_feed')
    return dict(enabled=False, status='not_submitted', blocking_reasons=reasons,
                source_age_seconds=age, account_unchanged=True)


def expiry(created_at):
    return (datetime.fromisoformat(created_at.replace('Z', '+00:00')) +
            timedelta(seconds=DECISION_TTL_SECONDS)).isoformat().replace('+00:00', 'Z')
