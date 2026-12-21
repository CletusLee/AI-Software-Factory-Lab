"""Call the payment AgentOS over its own loopback; print only safe test fields."""
import json
import sys
import sqlite3
from uuid import uuid4

import httpx

expected = sys.argv[1]
with httpx.Client(timeout=30, follow_redirects=False) as client:
    metadata = client.get('http://127.0.0.1:8001/workflows/payment-review')
    metadata.raise_for_status()
    assert metadata.json()['id'] == 'payment-review'
    session = str(uuid4())
    response = client.post('http://127.0.0.1:8001/workflows/payment-review/runs',
                           data={'session_id': session, 'message': 'fixture', 'stream': 'false'})
    data = response.json()
    with sqlite3.connect('file:/tmp/consumer-agentos.sqlite?mode=ro', uri=True) as db:
        rows = db.execute('SELECT status FROM agno_runs WHERE session_id=? AND workflow_id=?',
                          (session, 'payment-review')).fetchall()
    assert rows == [('COMPLETED' if expected == 'allow' else 'ERROR',)], rows
    if response.status_code == 500 and expected == 'deny':
        print(json.dumps({'http': 500, 'status': 'ERROR', 'source': 'agno_runs'}))
        sys.exit(0)
    response.raise_for_status()
    steps = data.get('step_results') or []
    print(json.dumps({'http': response.status_code, 'status': data.get('status'),
                      'content': data.get('content'),
                      'steps': [{'success': s.get('success'), 'error': s.get('error'),
                                 'content': s.get('content')} for s in steps]}))
    if expected == 'allow':
        assert data.get('status') == 'COMPLETED' and data.get('content') == 'Analysis completed', data
    else:
        assert data.get('status') in {'FAILED', 'ERROR'}, data.get('status')
        assert any(s.get('success') is False for s in steps), 'missing failed step'
