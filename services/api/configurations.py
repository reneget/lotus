#!/usr/bin/env python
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

"""Runtime configuration for the Lotus API.

Everything is environment driven so the container can be configured from
``.env`` without rebuilding. The service list accepts a compact syntax:

    SERVICES="10.0.0.2:8080=shop,10.0.0.2:9090=api"
"""

from __future__ import annotations

import os
from pathlib import Path

traffic_dir = Path(os.getenv("LOTUS_TRAFFIC_DIR", "/traffic"))
dump_pcaps_dir = Path(os.getenv("DUMP_PCAPS", "/traffic"))

tick_length = int(os.getenv("TICK_LENGTH", 2 * 60 * 1000))
flag_lifetime = int(os.getenv("FLAG_LIFETIME", 5))
start_date = os.getenv("TICK_START", "2018-06-27T13:00:00+02:00")
flag_regex = os.getenv("FLAG_REGEX", "[A-Z0-9]{31}=")
vm_ip = os.getenv("VM_IP", "")
visualizer_url = os.getenv("VISUALIZER_URL", "")


def parse_services(raw: str) -> list[dict]:
    """Parse ``ip:port=name`` entries separated by commas.

    Malformed entries are skipped instead of crashing the API.
    """
    services: list[dict] = []
    for token in raw.split(","):
        token = token.strip()
        if not token:
            continue
        endpoint, _, name = token.partition("=")
        endpoint = endpoint.strip()
        name = name.strip() or endpoint
        host, sep, port = endpoint.rpartition(":")
        if not sep:
            continue
        try:
            port_number = int(port)
        except ValueError:
            continue
        services.append({"ip": host, "port": port_number, "name": name})
    return services


services = parse_services(os.getenv("SERVICES", ""))

# Optional catch-all service for traffic that does not target a known endpoint.
if vm_ip:
    services.append({"ip": vm_ip, "port": -1, "name": "other"})
