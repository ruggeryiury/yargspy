using CommandLine;
using MIDIMerger.Core;

var parser = new Parser(settings => settings.HelpWriter = null);
parser.ParseArguments<ArgParseOptions>(args)
.WithParsed(InitMIDIMerger)
.WithNotParsed(errs => ArgErrorsFallback(args, errs));

static void InitMIDIMerger(ArgParseOptions options)
{
  try
  {
    MIDIMerge.MergeMIDIFiles(options.MainMidiPath, options.OutputPath, options.UpdateMidiPath);
  }
  catch (Exception e)
  {
    ExceptionsFallback(e);
  }
}

static void ArgErrorsFallback(string[] args, IEnumerable<Error> errs)
{
  Console.WriteLine("MIDIMerger v0.1");
  Console.WriteLine("To show help: --help\n");

  int argsCount = args.Length;
  int errsCount = errs.Count();

  if (argsCount == 0)
  {
    Console.Error.WriteLine("ERROR:");
    Console.Error.WriteLine("No arguments provided.");
    Environment.Exit(1);
  }
  else if (args.Contains("--help"))
  {
    Console.WriteLine("ARGUMENTS:");
    Console.WriteLine("(pos. arg 0)                     MainMidiPath:");
    Console.WriteLine("Path                             The original MIDI file of the song, without updates.\n");

    Console.WriteLine("(pos. arg 1)                     UpdateMidiPath:");
    Console.WriteLine("Path                             The path to the MIDI with updates.\n");

    Console.WriteLine("(pos. arg 2)                     UpgradeMidiPath:");
    Console.WriteLine("Path (OPTIONAL)                  The path to the MIDI with PRO Guitar/Bass upgrades.\n");

    Console.WriteLine("-o --output                      OutputPath");
    Console.WriteLine("Path                             The output path of the merged MIDI");

    Environment.Exit(0);
  }
  else if (errsCount > 0)
  {
    if (errsCount > 1) Console.Error.WriteLine("ERRORS:");
    else Console.Error.WriteLine("ERROR:");

    foreach (var err in errs)
    {

      if (err is BadFormatConversionError e)
      {
        if (e.NameInfo.LongName == "read-mode")
        {
          Console.Error.WriteLine("Provided read mode value is not valid.\nValid values: 0, 1, 2, 3.\n");
        }
      }
    }
  }
}

static void ExceptionsFallback(Exception e)
{
  Console.Error.WriteLine("YARG Replay Validator v0.1");
  Console.Error.WriteLine("To show help: --help\n");

  Console.Error.WriteLine("ERROR:");
  Console.Error.WriteLine(e.Message);
  Environment.Exit(1);
}

class ArgParseOptions
{
  [Value(0, MetaName = "MainMidiPath", Required = true)]
  public required string MainMidiPath { get; set; }
  // [Value(1, MetaName = "OutputPath", Required = true)]
  // public required string OutputPath { get; set; }
  [Value(1, MetaName = "UpdateMidiPath", Required = true)]
  public required string UpdateMidiPath { get; set; }

  [Option('o', "output", Required = true)]
  public required string OutputPath { get; set; }
  // [Value(2, MetaName = "UpgradeMidiPath")]
  // public required string? UpgradeMidiPath { get; set; }

}