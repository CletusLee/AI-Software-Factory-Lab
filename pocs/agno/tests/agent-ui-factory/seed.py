"""Generate only local synthetic records in run.mjs's disposable project."""

import os
from importlib.metadata import version

from langfuse import Evaluation, get_client

if os.environ.get("LANGFUSE_BASE_URL") != "http://langfuse:3000" or os.environ.get("CAP_TEMPORARY") != "yes":
    raise SystemExit("Requires the temporary Compose project from run.mjs")

client = get_client()
dataset = "Synthetic comparison"
scores = {
    "Improves": (0, 1),
    "Regresses": (1, 0),
    "Stable": (1, 1),
    "Unscored": (1, None),
    "Left only": (1, None),
    "Right only": (None, 0),
}


def seed():
    client.create_dataset(name=dataset)
    items = {}
    for name in scores:
        # Equal content on distinct IDs must never create a pair.
        prompt = "Same input" if name.endswith("only") else name
        items[name] = client.create_dataset_item(
            dataset_name=dataset, input="Question " + prompt,
            expected_output="Expected " + prompt, metadata={"scenario": name},
        )

    for variant in ("A", "B"):
        selected = [item for name, item in items.items()
                    if name != ("Right only" if variant == "A" else "Left only")]
        if variant == "B":
            selected.reverse()

        def task(*, item, **kwargs):
            return f"{variant} answer for {item.metadata['scenario']}"

        def evaluate(*, output, **kwargs):
            case = output.split(" answer for ")[1]
            value = scores[case][0 if variant == "A" else 1]
            if value is None:
                return []
            return Evaluation(name="outcome_correct", value=value, data_type="NUMERIC",
                              comment=f"{variant} judgement on {case}")

        name = f"Review {variant} + sample"
        client.run_experiment(
            name=name, run_name=name, data=selected, task=task,
            evaluators=[evaluate], max_concurrency=1,
            metadata={"poc": "agno", "variant": variant, "target": "agent",
                      "dimension": "exercise", "split": "local", "agent_id": "synthetic",
                      "runtime_code_revision": "same-evaluator", "case_count": len(selected)},
        )
        client.flush()
        print("Completed variant", variant, flush=True)


try:
    seed()
    print("SDK", version("langfuse"), flush=True)
finally:
    client.shutdown()
