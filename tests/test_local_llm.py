from app.services.runner import _is_local_url


def test_local_urls():
    assert _is_local_url("http://localhost:1234/v1")
    assert _is_local_url("http://127.0.0.1:11434/v1")
    assert _is_local_url("http://192.168.1.5:1234/v1")
    assert _is_local_url("http://host.docker.internal:1234/v1")


def test_cloud_urls():
    assert not _is_local_url("https://api.openai.com/v1")
    assert not _is_local_url("https://generativelanguage.googleapis.com/v1beta/openai/")
    assert not _is_local_url("")
