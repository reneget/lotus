#!/usr/bin/env python3
# -*- coding: utf-8 -*-

# This file is part of Flower.
#
# Copyright ©2018 Nicolò Mazzucato
# Copyright ©2018 Antonio Groza
# Copyright ©2018 Brunello Simone
# Copyright ©2018 Alessio Marotta
# DO NOT ALTER OR REMOVE COPYRIGHT NOTICES OR THIS FILE HEADER.
#
# Flower is free software: you can redistribute it and/or modify
# it under the terms of the GNU General Public License as published by
# the Free Software Foundation, either version 3 of the License, or
# (at your option) any later version.
#
# Flower is distributed in the hope that it will be useful,
# but WITHOUT ANY WARRANTY; without even the implied warranty of
# MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
# GNU General Public License for more details.
#
# You should have received a copy of the GNU General Public License
# along with Flower.  If not, see <https://www.gnu.org/licenses/>.

"""Lotus API service.

A thin Flask layer over the TimescaleDB traffic store. Every endpoint is
read-only except ``/star`` which toggles a tag on a single flow.
"""

import dataclasses
import os
import re
import traceback
import uuid
from ipaddress import ip_network
from pathlib import Path

import dateutil.parser
from flask import Flask, Response, request, send_file
from flask_cors import CORS
from requests import get

from configurations import (
    services,
    traffic_dir,
    start_date,
    tick_length,
    visualizer_url,
    flag_lifetime,
    flag_regex,
    dump_pcaps_dir,
)
from data2req import convert_flow_to_http_requests, convert_single_http_requests
from flow2pwn import flow2pwn
import database, json_util

LOTUS_VERSION = os.getenv("LOTUS_VERSION", "2.0.0")

application = Flask(__name__)
application.config["JSON_SORT_KEYS"] = False

# CORS is opt-in: when the UI is served from the same origin (the default
# deployment), no browser preflight is needed and a wide-open policy would only
# widen the attack surface.
_cors_origins = os.getenv("LOTUS_CORS_ORIGINS", "").strip()
if _cors_origins:
    allowed = [o.strip() for o in _cors_origins.split(",") if o.strip()]
    CORS(application, resources={r"/*": {"origins": allowed}})

db = database.Pool(os.environ["TIMESCALE"])


def return_json_response(object, **kwargs):
    return Response(json_util.dumps(object), mimetype="application/json", **kwargs)


def return_text_response(object, **kwargs):
    return Response(object, mimetype="text/plain", **kwargs)


def _error(message, status=400):
    return return_json_response({"error": message}, status=status)


@application.route("/")
def index():
    return return_json_response(
        {
            "name": "lotus",
            "version": LOTUS_VERSION,
            "description": "Attack-defence traffic analysis API",
            "endpoints": [
                "/health",
                "/overview",
                "/flags",
                "/query",
                "/stats",
                "/tags",
                "/services",
                "/tick_info",
                "/under_attack",
            ],
        }
    )


@application.route("/version")
def version():
    return return_json_response({"name": "lotus", "version": LOTUS_VERSION})


@application.route("/health")
def health():
    """Liveness + database reachability probe used by Docker healthchecks."""
    try:
        with db.connection() as c:
            c.execute("SELECT 1")
    except Exception as ex:  # noqa: BLE001 - surface the reason to operators
        return return_json_response(
            {
                "status": "degraded",
                "version": LOTUS_VERSION,
                "database": "unreachable",
                "error": type(ex).__name__,
            },
            status=503,
        )
    return return_json_response(
        {"status": "ok", "version": LOTUS_VERSION, "database": "reachable"}
    )


@application.route("/tick_info")
def getTickInfo():
    data = {
        "startDate": start_date,
        "tickLength": tick_length,
        "flagLifetime": flag_lifetime,
    }
    return return_json_response(data)


@application.route("/overview")
def overview():
    """Aggregate counters for the dashboard."""
    try:
        with db.connection() as c:
            data = c.overview()
    except Exception as ex:  # noqa: BLE001
        return _error(f"{type(ex).__name__}: {ex}", status=500)
    data["services"] = len([s for s in services if s.get("port", -1) >= 0])
    return return_json_response(data)


@application.route("/flags")
def flags():
    """Distinct flags and flag-ids observed in captured traffic."""
    try:
        with db.connection() as c:
            data = c.flag_inventory()
    except Exception as ex:  # noqa: BLE001
        return _error(f"{type(ex).__name__}: {ex}", status=500)
    return return_json_response(data)


@application.route("/query", methods=["POST"])
def query():
    query = request.get_json(silent=True)
    if not isinstance(query, dict):
        return _error("Request body must be a JSON object")

    try:
        flow_query = database.FlowQuery(
            regex_insensitive=(
                re.compile(query["regex_insensitive"])
                if query.get("regex_insensitive")
                else None
            ),
            ip_src=ip_network(query["ip_src"]) if query.get("ip_src") else None,
            ip_dst=ip_network(query["ip_dst"]) if query.get("ip_dst") else None,
            port_src=query.get("port_src"),
            port_dst=query.get("port_dst"),
            time_from=(
                dateutil.parser.parse(query["time_from"])
                if query.get("time_from")
                else None
            ),
            time_to=(
                dateutil.parser.parse(query["time_to"]) if query.get("time_to") else None
            ),
            tags_include=[str(elem) for elem in query.get("tags_include", [])],
            tags_exclude=[str(elem) for elem in query.get("tags_exclude", [])],
            flags=[str(elem) for elem in query.get("flags", [])],
            flagids=[str(elem) for elem in query.get("flagids", [])],
            tag_intersection_and=query.get("tag_intersection_mode", "").lower() == "and",
        )
    except (re.error, ValueError) as error:
        return _error(str(error), status=400)

    try:
        with db.connection() as c:
            flows = c.flow_query(flow_query)
    except Exception as ex:  # noqa: BLE001
        return _error(f"{type(ex).__name__}: {ex}", status=500)

    flows = list(map(dataclasses.asdict, flows))
    return return_json_response(flows)


@application.route("/stats")
def getStats():
    query = request.args

    try:
        stats_query = database.StatsQuery(
            service=query.get("service") or None,
            tick_from=int(query["tick_from"]) if "tick_from" in query else None,
            tick_to=int(query["tick_to"]) if "tick_to" in query else None,
        )
    except ValueError as error:
        return _error(str(error), status=400)

    try:
        with db.connection() as c:
            stats = c.stats_query(stats_query)
    except Exception as ex:  # noqa: BLE001
        return _error(f"{type(ex).__name__}: {ex}", status=500)

    return return_json_response(list(stats.values()))


@application.route("/under_attack")
def getUnderAttack():
    """Proxy the visualizer's under-attack timeline.

    A missing or dead visualizer must never break the whole UI, so failures
    degrade to an empty mapping instead of propagating an exception.
    """
    if not visualizer_url:
        return return_json_response({})
    try:
        res = get(
            f"{visualizer_url}/api/under-attack",
            params={
                "from_tick": request.args.get("from_tick"),
                "to_tick": request.args.get("to_tick"),
            },
            timeout=10,
        )
        res.raise_for_status()
        return return_json_response(res.json())
    except Exception as ex:  # noqa: BLE001
        application.logger.warning("under_attack proxy failed: %s", ex)
        return return_json_response({})


@application.route("/tags")
def getTags():
    try:
        with db.connection() as c:
            tags = c.tag_list()
    except Exception as ex:  # noqa: BLE001
        return _error(f"{type(ex).__name__}: {ex}", status=500)
    return return_json_response(tags)


@application.route("/star", methods=["POST"])
def setStar():
    query = request.get_json(silent=True) or {}
    if not query.get("id"):
        return _error("Missing 'id'")
    try:
        flow_id = uuid.UUID(query.get("id"))
    except (ValueError, TypeError):
        return _error("Invalid 'id'")
    apply = bool(query.get("star"))
    try:
        with db.connection() as c:
            c.flow_tag(flow_id, "starred", apply)
    except Exception as ex:  # noqa: BLE001
        return _error(f"{type(ex).__name__}: {ex}", status=500)
    return return_text_response("ok!")


@application.route("/services")
def getServices():
    return return_json_response(services)


@application.route("/flag_regex")
def getFlagRegex():
    return return_json_response(flag_regex)


@application.route("/flow/<id>")
def getFlowDetail(id):
    try:
        flow_id = uuid.UUID(id)
    except (ValueError, TypeError):
        return _error("Invalid flow id", status=404)
    try:
        with db.connection() as c:
            flow = c.flow_detail(flow_id)
    except Exception as ex:  # noqa: BLE001
        return _error(f"{type(ex).__name__}: {ex}", status=500)
    if not flow:
        return _error("Flow not found", status=404)
    return return_json_response(flow)


@application.route("/to_single_python_request", methods=["POST"])
def convertToSingleRequest():
    flow_id = request.args.get("id", "")
    item_index = request.args.get("index", "")

    if flow_id == "":
        return return_text_response(
            "There was an error while converting the request:\n{}: {}".format(
                "No flow id", "No flow id param"
            )
        )
    if item_index == "":
        return return_text_response(
            "There was an error while converting the request:\n{}: {}".format(
                "No index", "No item index param"
            )
        )

    try:
        flow_id = uuid.UUID(flow_id)
        item_index = int(item_index)
    except (ValueError, TypeError):
        return return_text_response(
            "There was an error while converting the request:\n{}: {}".format(
                "Invalid parameters", "Could not parse id/index"
            )
        )

    with db.connection() as c:
        flow = c.flow_detail(flow_id)
    if not flow:
        return return_text_response(
            "There was an error while converting the request:\n{}: {}".format(
                "Invalid flow", "Invalid flow id"
            )
        )
    if item_index >= len(flow.items):
        return return_text_response(
            "There was an error while converting the request:\n{}: {}".format(
                "Invalid index", "Index out of range"
            )
        )

    tokenize = bool(request.args.get("tokenize", False))
    use_requests_session = bool(request.args.get("use_requests_session", False))
    try:
        converted = convert_single_http_requests(
            flow, item_index, tokenize, use_requests_session
        )
    except Exception as ex:  # noqa: BLE001
        return return_text_response(
            "There was an error while converting the request:\n{}: {}".format(
                type(ex).__name__, traceback.format_exc()
            )
        )
    return return_text_response(converted)


@application.route("/to_python_request/<id>")
def convertToRequests(id):
    try:
        flow_id = uuid.UUID(id)
    except (ValueError, TypeError):
        return return_text_response(
            "There was an error while converting the request:\n{}: {}".format(
                "Invalid flow", "Invalid flow id"
            )
        )
    with db.connection() as c:
        flow = c.flow_detail(flow_id)
    if not flow:
        return return_text_response(
            "There was an error while converting the request:\n{}: {}".format(
                "Invalid flow", "Invalid flow id"
            )
        )
    tokenize = bool(request.args.get("tokenize", True))
    use_requests_session = bool(request.args.get("use_requests_session", True))
    try:
        converted = convert_flow_to_http_requests(flow, tokenize, use_requests_session)
    except Exception as ex:  # noqa: BLE001
        return return_text_response(
            "There was an error while converting the request:\n{}: {}".format(
                type(ex).__name__, traceback.format_exc()
            )
        )
    return return_text_response(converted)


@application.route("/to_pwn/<id>")
def confertToPwn(id):
    try:
        flow_id = uuid.UUID(id)
    except (ValueError, TypeError):
        return return_text_response(
            "There was an error while converting the request:\n{}: {}".format(
                "Invalid flow", "Invalid flow id"
            )
        )
    with db.connection() as c:
        flow = c.flow_detail(flow_id)
    if not flow:
        return return_text_response(
            "There was an error while converting the request:\n{}: {}".format(
                "Invalid flow", "Invalid flow id"
            )
        )
    return return_text_response(flow2pwn(flow))


@application.route("/download/")
def downloadFile():
    filepath = request.args.get("file")
    if filepath is None:
        return return_text_response(
            "There was an error while downloading the requested file:\n{}: {}".format(
                "Invalid 'file'", "No 'file' given"
            )
        )
    filepath = Path(filepath).resolve()

    # Check for path traversal by resolving the file first.
    if traffic_dir not in filepath.parents and dump_pcaps_dir not in filepath.parents:
        return return_text_response(
            "There was an error while downloading the requested file:\n{}: {}".format(
                "Invalid 'file'",
                "'file' was not in a subdirectory of traffic_dir or dump_pcaps_dir",
            )
        )

    try:
        return send_file(filepath, as_attachment=True)
    except FileNotFoundError:
        return return_text_response(
            "There was an error while downloading the requested file:\n{}: {}".format(
                "Invalid 'file'", "'file' not found"
            )
        )


def create_app():
    db.open()
    return application


if __name__ == "__main__":
    try:
        db.open()
        application.run(host="0.0.0.0", threaded=True)
    finally:
        db.close()
