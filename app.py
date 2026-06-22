import os
import json
import subprocess
import tempfile
import requests

from flask import Flask, render_template, request, jsonify

app = Flask(__name__)

ENGINE_PATH = os.path.join(
    os.path.dirname(__file__),
    "engine",
    "analyzer"
)

DEEZER_BASE = "https://api.deezer.com"


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/analyze", methods=["POST"])
def analyze():
    body = request.get_json(force=True)

    engine_input = body.get("engineInput")

    if not engine_input:
        return jsonify({
            "error": "Missing engineInput"
        }), 400

    with tempfile.NamedTemporaryFile(
        mode="w",
        suffix=".json",
        delete=False
    ) as tf:
        json.dump(engine_input, tf)
        tmp_path = tf.name

    try:
        result = subprocess.run(
            [ENGINE_PATH, tmp_path],
            capture_output=True,
            text=True,
            timeout=15
        )

        if result.returncode != 0:
            return jsonify({
                "error": f"Engine error: {result.stderr[:300]}"
            }), 500

        metrics = json.loads(result.stdout)

        return jsonify({
            "metrics": metrics
        })

    finally:
        if os.path.exists(tmp_path):
            os.unlink(tmp_path)


@app.route("/deezer-proxy/search/<search_type>")
def deezer_search(search_type):
    """
    Supported:
      /deezer-proxy/search/artist
      /deezer-proxy/search/album
      /deezer-proxy/search/track
    """

    if search_type not in {"artist", "album", "track"}:
        return jsonify({
            "error": "Invalid Deezer search type"
        }), 400

    query = request.args.get("q", "")
    limit = request.args.get("limit", "1")

    try:
        r = requests.get(
            f"{DEEZER_BASE}/search/{search_type}",
            params={
                "q": query,
                "limit": limit
            },
            timeout=10
        )

        return jsonify(r.json())

    except Exception as e:
        return jsonify({
            "error": str(e)
        }), 500


@app.route("/health")
def health():
    return jsonify({
        "status": "ok"
    })


if __name__ == "__main__":
    app.run(
        host="0.0.0.0",
        port=5177,
        debug=False
    )
