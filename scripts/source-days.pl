#!/usr/bin/perl
# Prints, one JSON line per day and Mass, the texts Divinum Officium's own Mass
# program (1960 rubrics, Latin and English) chooses. Called by build-source-days.mjs.
#   source-days.pl <Divinum Officium folder> <first year> <last year>
use strict; use warnings;
use Cwd qw(abs_path);
use FindBin; # loaded before the folder changes: the program itself asks for it
my ($root, $y0, $y1) = @ARGV;
my $dir = abs_path("$root/web/cgi-bin/missa") or die "no Mass program under $root\n";
$FindBin::Bin = $dir;
my $loop = do { local $/; <DATA> };
open(my $in, '<:encoding(utf-8)', "$dir/missa.pl") or die "missa.pl: $!\n";
my $head = do { local $/; <$in> };
$head =~ s/^#prepare main pages.*//ms or die "missa.pl has changed: '#prepare main pages' not found\n";
$head =~ s/^use FindBin.*$//m;
$head =~ s/\$Bin\b/$dir/g;
chdir $dir or die "$dir: $!\n";
@ENV{qw(REQUEST_METHOD QUERY_STRING)} = ('GET', 'version=Rubrics 1960 - 1960&lang1=Latin&lang2=English');
@ENV{qw(SOURCE_Y0 SOURCE_Y1)} = ($y0, $y1);
@ARGV = ();
no strict; no warnings;
eval $head . $loop;
die $@ if $@;
__DATA__
use JSON::PP;
my $J = JSON::PP->new->utf8->canonical;
binmode(STDOUT, ':raw');
$content = 1; $rubrics = 1; $solemn = 0;
load_languages_data($lang1, $lang2, $langfb, $version, $missa);
for my $y ($ENV{SOURCE_Y0} .. $ENV{SOURCE_Y1}) {
  my @length = (31, (leapyear($y) ? 29 : 28), 31, 30, 31, 30, 31, 31, 30, 31, 30, 31);
  for my $m (1 .. 12) { for my $d (1 .. $length[$m - 1]) {
    my @masses = ($m == 12 && $d == 25) || ($m == 11 && ($d == 2 || $d == 3)) ? (1, 2, 3) : (1);
    for my $n (@masses) {
      $missanumber = $n; $votive = ''; our $hora = '';
      precedence(sprintf('%02d-%02d-%04d', $m, $d, $y));
      setsecondcol();
      my %o = (date => sprintf('%04d-%02d-%02d', $y, $m, $d), n => $n, winner => $winner, color => DivinumOfficium::Main::liturgical_color($dayname[1] || ''));
      { our @s = (); $o{gloria} = gloriflag() ? 0 : 1; $o{credo} = Credo() ? 0 : 1; }
      for my $s (qw(Introitus Lectio Graduale Evangelium Offertorium Communio)) {
        $o{$s} = [getitem($s, $lang1), getitem($s, $lang2)];
      }
      for my $s (qw(Oratio Secreta Postcommunio)) {
        our @s = (); our $label = $s;
        $column = 1; my $la = oratio($lang1, $s);
        $column = 2; my $en = oratio($lang2, $s);
        $o{$s} = [$la, $en];
      }
      print $J->encode(\%o), "\n";
    }
  } }
}
