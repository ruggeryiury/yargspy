using CommandLine;

namespace MIDIMerger.ArgParser
{

  public enum HashOutput
  {
    Base64,
    Hex,
    Base64Url,
  }
  [Verb("merge", HelpText = "Merge MIDI files")]
  public sealed class MIDIMergerOptions
  {
    [Value(0, MetaName = "MainMidiPath", Required = true)]
    public required string MainMidiPath { get; set; }
    [Value(1, MetaName = "UpdateMidiPath", Required = true)]
    public required string UpdateMidiPath { get; set; }

    [Value(2, MetaName = "UpgradeMidiPath")]
    public string? UpgradeMidiPath { get; set; }

    [Option('o', "output", Required = true)]
    public required string OutputPath { get; set; }
  }

  [Verb("hash", HelpText = "Calcute the hash of a chart while merging")]
  public sealed class MIDIHashCalculatorOptions
  {
    [Value(0, MetaName = "MainMidiPath", Required = true)]
    public required string MainMidiPath { get; set; }
    [Value(1, MetaName = "UpdateMidiPath", Required = true)]
    public required string UpdateMidiPath { get; set; }

    [Value(2, MetaName = "UpgradeMidiPath")]
    public string? UpgradeMidiPath { get; set; }
    [Option('e', "encoding", Default = 0, HelpText = """
    The output encoding of the hash.
    0 = Base64
    1 = Hex
    2 = Base64Url
    """)]
    public HashOutput Encoding { get; set; }
  }
  public class ArgParserHelp
  {
    public static void PrintMIDIMergerHelp()
    {
      Console.WriteLine("USAGE:");
      Console.WriteLine("-o --output              | (REQUIRED)");
      Console.WriteLine("Path                     | The output path of the merged MIDI chart.\n");

      Console.WriteLine("POSITIONAL ARGUMENTS");
      Console.WriteLine("MainMIDIPath             | (REQUIRED)");
      Console.WriteLine("Path                     | The path to the main MIDI file.\n");
      Console.WriteLine("UpdateMIDIPath           | (REQUIRED)");
      Console.WriteLine("Path                     | The path to the update MIDI file.\n");
      Console.WriteLine("UpgradeMIDIPath          | (OPTIONAL)");
      Console.WriteLine("Path                     | The path to the upgrade MIDI file.\n");
    }

    public static void PrintMIDIHashCalculatorHelp()
    {

      Console.WriteLine("USAGE:");
      Console.WriteLine("-e --encoding            | (OPTIONAL)");
      Console.WriteLine("int (0 - 2)              | The output encoding of the Hash. Default is Base64.");
      Console.WriteLine("                         | 0 = Base64");
      Console.WriteLine("                         | 1 = Hex");
      Console.WriteLine("                         | 2 = Base64URL\n");

      Console.WriteLine("POSITIONAL ARGUMENTS");
      Console.WriteLine("MainMIDIPath             | (REQUIRED)");
      Console.WriteLine("Path                     | The path to the main MIDI file.\n");
      Console.WriteLine("UpdateMIDIPath           | (REQUIRED)");
      Console.WriteLine("Path                     | The path to the update MIDI file.\n");
      Console.WriteLine("UpgradeMIDIPath          | (OPTIONAL)");
      Console.WriteLine("Path                     | The path to the upgrade MIDI file.\n");
    }
  }
}