using CommandLine;
using CommandLine.Text;
using MIDIMerger.ArgParser;
using MIDIMerger.Core;

var parser = new Parser(settings => { settings.HelpWriter = null; });

return await parser.ParseArguments<MIDIMergerOptions, MIDIHashCalculatorOptions>(args)
  .MapResult(
    (MIDIMergerOptions options) => Task.FromResult<int>(MIDIMerge.MergeMIDIFiles(options.OutputPath, options.MainMidiPath, options.UpdateMidiPath, options.UpgradeMidiPath)),
    async (MIDIHashCalculatorOptions options) =>
    {
      var hash = await MIDIMerge.ConcatAndHashMIDIFiles(options.Encoding, options.MainMidiPath, options.UpdateMidiPath, options.UpgradeMidiPath);
      Console.WriteLine(hash);
      return 0;
    },
    errors =>
    {
      Console.WriteLine("MIDIMerger v1.0\nTo show help: -h / --help\n");
      if (args.Length == 0)
      {
        Console.WriteLine("ERROR: No arguments provided\n");

        Console.WriteLine("OPERATIONS:");
        Console.WriteLine("merge          | Merge MIDI files\n");
        Console.WriteLine("hash           | Calcute the hash of a chart while merging\n");
      }

      else if (errors.IsHelp())
      {

        if (args.Contains("merge")) ArgParserHelp.PrintMIDIMergerHelp();
        else if (args.Contains("hash")) ArgParserHelp.PrintMIDIHashCalculatorHelp();
        else
        {
          Console.WriteLine("OPERATIONS:");
          Console.WriteLine("merge          | Merge MIDI files\n");
          Console.WriteLine("hash           | Calcute the hash of a chart while merging\n");
        }
      }
      else
      {
        var sentenceBuilder = SentenceBuilder.Create();
        foreach (Error error in errors) Console.Error.WriteLine($"ERROR: {sentenceBuilder.FormatError(error)}");
        Console.WriteLine('\n');

        if (args.Contains("merge")) ArgParserHelp.PrintMIDIMergerHelp();
        else if (args.Contains("hash")) ArgParserHelp.PrintMIDIHashCalculatorHelp();
      }

      return Task.FromResult<int>(1);
    });