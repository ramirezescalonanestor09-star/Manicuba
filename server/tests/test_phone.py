from apps.common.phone import is_valid_phone, normalize_phone


def test_normalize_adds_cuban_prefix():
    assert normalize_phone("55551234") == "+5355551234"
    assert normalize_phone("5 555 1234") == "+5355551234"


def test_normalize_respects_plus_prefix():
    assert normalize_phone("+5355551234") == "+5355551234"
    assert normalize_phone(" +1 305-5551234 ") == "+13055551234"


def test_normalize_converts_double_zero():
    assert normalize_phone("005355551234") == "+5355551234"


def test_is_valid_phone_accepts_e164_and_rejects_junk():
    assert is_valid_phone("+5355551234") is True
    assert is_valid_phone("55551234") is True
    assert is_valid_phone("123") is False
    assert is_valid_phone("abcde") is False


def test_normalize_cuban_landline_gets_prefix():
    assert normalize_phone("78123456") == "+5378123456"
    assert normalize_phone("7-812-3456") == "+5378123456"
