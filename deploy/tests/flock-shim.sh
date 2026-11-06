#!/usr/bin/env bash
# Stands in for util-linux `flock -n <fd>` on machines that do not have it (macOS). The lock is taken on the
# file description the caller already opened, so it lasts as long as the calling process, like the real one.
exec perl -e 'use Fcntl qw(:flock); open(my $f, ">&=", $ARGV[1]) or exit 2; flock($f, LOCK_EX|LOCK_NB) or exit 1' -- "$@"
