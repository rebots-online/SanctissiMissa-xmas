# matins-days — prints, one JSON line a day, what Divinum Officium's own
# programs reckon for Matins under the 1960 rubrics: the office, its Common, its
# rank and its rules. Run by scripts/build-matins-days.mjs.
# Usage: perl scripts/matins-days.pl <divinum-officium checkout> <year,year,...>
use strict; use warnings; use Cwd qw(abs_path); use FindBin;
my ($root, $years) = @ARGV;
my $dir = abs_path("$root/web/cgi-bin/horas");
$FindBin::Bin = $dir;
my $loop = do { local $/; <DATA> };
open(my $in, '<:encoding(utf-8)', "$dir/officium.pl") or die "$dir/officium.pl: $!";
my $head = do { local $/; <$in> };
# The program up to where it reckons one day; the loop below does the rest.
$head =~ s/^precedence\(\$date1\);.*//ms or die 'officium.pl has changed';
$head =~ s/^use FindBin.*$//m;
$head =~ s/\$Bin\b/$dir/g;
$head =~ s/substr\(\$0, rindex\(\$0, '\/'\) \+ 1\)/'officium.pl'/;
chdir $dir;
@ENV{qw(REQUEST_METHOD QUERY_STRING MATINS_YEARS)} = ('GET', 'command=prayMatutinum&version=Rubrics 1960 - 1960&lang2=English', $years);
@ARGV = ();
no strict; no warnings;
eval $head . $loop;
die $@ if $@;
__DATA__
use JSON::PP;
my $J = JSON::PP->new->utf8->canonical;
binmode(STDOUT, ':raw');
load_languages_data($lang1, $lang2, $langfb, $version, $missa);
for my $y (split(',', $ENV{MATINS_YEARS})) {
  my @len = (31, (leapyear($y) ? 29 : 28), 31, 30, 31, 30, 31, 31, 30, 31, 30, 31);
  for my $m (1 .. 12) {
    for my $d (1 .. $len[$m - 1]) {
      $hora = 'Matutinum'; $votive = 'Hodie';
      precedence(sprintf('%02d-%02d-%04d', $m, $d, $y));
      setsecondcol();
      print $J->encode({ winner => $winner, commune => $commune, ctype => $communetype, scriptura => $scriptura,
        rank => $rank, rule => $rule, type => gettype1960() }), "\n";
    }
  }
}
