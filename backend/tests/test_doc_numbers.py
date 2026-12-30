"""The list of sentences with our own numbers (evaluation/doc_numbers.py) still fits the texts."""
import pytest

from evaluation import doc_numbers


@pytest.mark.parametrize("sentence", doc_numbers.SENTENCES, ids=lambda s: f"{s.file.split('/')[-1]}: {s.text[:40]}")
def test_every_sentence_is_in_its_file_once(sentence):
    """Whoever rewrites one changes it in SENTENCES too, otherwise nobody notices when its number is out of date."""
    assert doc_numbers.written(sentence) is not None


def test_a_table_gets_new_rows_and_the_rest_stays():
    text = "before\n\n  | piano | a |\n  |---|---|\n  | x | 1 |\n  | y | 2 |\n\n  | other | a |\n  |---|---|\n  | x | 1 |\n"
    assert doc_numbers.with_table(text, "| piano |", ["z | 3"]) == text.replace("  | x | 1 |\n  | y | 2 |\n", "  | z | 3 |\n")
