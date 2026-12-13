#!/bin/sh
set -e
tor_dir="/usr/lib/Motto/resources/tor"
if [ -d "$tor_dir" ]; then
  chmod 755 "$tor_dir/tor"
  chmod 644 "$tor_dir"/lib*.so* "$tor_dir/geoip" "$tor_dir/geoip6"
fi
