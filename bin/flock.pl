#!/usr/bin/perl
# flock(2) helper for bake (macOS has no flock(1); node has no flock API).
#
#   flock.pl try <file>                  exit 0 if the lock was free (taken and released), 1 if held
#   flock.pl hold <file> <wait-sec>      take the lock (waiting up to wait-sec), print LOCKED,
#                                        hold it until stdin closes; print TIMEOUT and exit 3 if not taken
#   flock.pl run-fd <fd> <wait-sec> -- cmd args...
#                                        lock the inherited fd, print LOCKED, wait for one line on stdin,
#                                        ("GO" or "GO <dir>": chdir to dir first), then exec cmd with the
#                                        fd still open, so cmd keeps the lock
use strict;
use warnings;
use Fcntl qw(:flock F_GETFD F_SETFD FD_CLOEXEC);
use Time::HiRes qw(sleep time);

$^F = 255;    # descriptors we open survive exec
$| = 1;

my $mode = shift @ARGV // '';

sub take {
    my ($fh, $wait) = @_;
    my $deadline = time + $wait;
    while (1) {
        return 1 if flock($fh, LOCK_EX | LOCK_NB);
        return 0 if time >= $deadline;
        sleep 0.1;
    }
}

if ($mode eq 'try') {
    my $file = shift @ARGV or exit 2;
    open(my $fh, '>>', $file) or exit 2;
    if (flock($fh, LOCK_EX | LOCK_NB)) { flock($fh, LOCK_UN); exit 0 }
    exit 1;
}
elsif ($mode eq 'hold') {
    my ($file, $wait) = @ARGV;
    open(my $fh, '>>', $file) or do { print "ERROR\n"; exit 2 };
    if (!take($fh, $wait // 0)) { print "TIMEOUT\n"; exit 3 }
    print "LOCKED\n";
    while (<STDIN>) { }
    exit 0;
}
elsif ($mode eq 'run-fd') {
    my $fd   = shift @ARGV;
    my $wait = shift @ARGV;
    shift @ARGV if @ARGV && $ARGV[0] eq '--';
    open(my $fh, '>>&=', $fd) or do { print "ERROR\n"; exit 2 };
    my $flags = fcntl($fh, F_GETFD, 0);
    fcntl($fh, F_SETFD, $flags & ~FD_CLOEXEC) if defined $flags;
    if (!take($fh, $wait // 0)) { print "TIMEOUT\n"; exit 3 }
    print "LOCKED\n";
    my $go = <STDIN>;
    exit 4 unless defined $go && $go =~ /^GO(?: (.+))?$/;
    if (defined $1 && length $1) { chdir($1) or do { print STDERR "chdir failed: $!\n"; exit 5 } }
    open(STDIN, '<', '/dev/null');
    exec { $ARGV[0] } @ARGV or do { print STDERR "exec failed: $!\n"; exit 127 };
}
else {
    print STDERR "usage: flock.pl try|hold|run-fd ...\n";
    exit 2;
}
