"""Small synthetic contract check; this is not a human-gesture accuracy test."""
import json
import numpy as np
import pytest
from gesture_cnn.train import train, session_splits
from gesture_cnn.predict import load_checkpoint, predict_window
from gesture_cnn.labels import CLASS_TO_ID


def test_gesture_checkpoint_and_prediction_roundtrip(tmp_path):
    rng = np.random.default_rng(42)
    count = 24
    x = rng.normal(size=(count, 8, 50)).astype('float32')
    class_ids = list(CLASS_TO_ID.values())[:2]
    classes = np.tile(class_ids, count // 2)
    motion = rng.uniform(size=(count, 7)).astype('float32')
    splits = np.repeat(['train','val','test'], 8)
    metadata = dict(window_samples=50, sample_rate_hz=250, window_ms=200,
                    hop_ms=50, label_delay_ms=0, filter={}, wiring='common')
    data = tmp_path / 'dataset.npz'
    np.savez(data, x=x, class_id=classes, motion=motion, motion_mask=np.ones_like(motion, dtype=bool),
             session=splits, split=splits, metadata=json.dumps(metadata))
    path = tmp_path / 'gesture.pt'
    train(data, path, epochs=1, batch_size=8)
    model, config = load_checkpoint(path)
    prediction = predict_window(model, config, x[0])
    assert np.isfinite(prediction['confidence'])
    assert sum(prediction['probabilities'].values()) == pytest.approx(1, abs=1e-6)
    assert config['channel_mean'] == pytest.approx(x[:8].mean(axis=(0,2)))
    with pytest.raises(ValueError, match='finite filtered'):
        predict_window(model, config, np.zeros((6,50)))
    with pytest.raises(ValueError, match='more than one split'):
        session_splits(np.array(['same','same','test']), np.array(['train','val','test']))
