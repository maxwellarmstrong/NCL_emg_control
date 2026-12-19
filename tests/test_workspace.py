from fastapi.testclient import TestClient
from emg_research import server


def test_arm_and_haptics_routes_and_separate_calibrations(tmp_path, monkeypatch):
    client = TestClient(server.app)
    for path, marker in [('/arm/', 'training-zip'), ('/arm/haptics.html', 'Haptic studio'), ('/', 'RESEARCH WORKSPACE')]:
        response = client.get(path)
        assert response.status_code == 200
        assert marker in response.text
    monkeypatch.setattr(server, 'ROOT', tmp_path)
    assert client.get('/calibration').status_code == 404
    for path, value in [('/calibration', 'eight'), ('/calibration-six', 'six'), ('/calibration-bipolar', 'pairs')]:
        assert client.put(path, content='not JSON').status_code == 400
        assert client.put(path, json={'calibration': value}).status_code == 204
    assert client.get('/calibration').json() == {'calibration': 'eight'}
    assert client.get('/calibration-six').json() == {'calibration': 'six'}
    assert client.get('/calibration-bipolar').json() == {'calibration': 'pairs'}
    assert not list(tmp_path.glob('*.tmp'))
