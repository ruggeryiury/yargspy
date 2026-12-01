using System.Security.Cryptography;
using Melanchall.DryWetMidi.Core;
using YARG.Core.Extensions;

namespace MIDIMerger.Core;

public class MIDIMerge
{
  public static void MergeMIDIFiles(string mainMidiPath, string outputPath, string updateMidiPath, string? upgradesMidiPath = null)
  {
    if (!File.Exists(mainMidiPath))
    {
      throw new FileNotFoundException($"Provided main MIDI path \"{mainMidiPath}\" does not exists.");
    }
    if (!File.Exists(updateMidiPath))
    {
      throw new FileNotFoundException($"Provided update MIDI path \"{updateMidiPath}\" does not exists.");
    }
    if (upgradesMidiPath != null && !File.Exists(upgradesMidiPath))
    {
      throw new FileNotFoundException($"Provided upgrade MIDI path \"{upgradesMidiPath}\" does not exists.");
    }

    if (File.Exists(outputPath))
    {
      File.Delete(outputPath);
    }

    using FileStream? mainMidiStream = new(mainMidiPath, FileMode.Open, FileAccess.Read, FileShare.Read);
    using FileStream? updMidiStream = new(updateMidiPath, FileMode.Open, FileAccess.Read, FileShare.Read);

    if (mainMidiStream == null || updMidiStream == null)
    {
      throw new Exception("An error occurred while trying to open a file stream to the provided main and update MIDI files.");
    }
    MidiFile mainMidi = MidiFile.Read(mainMidiStream);
    MidiFile updMidi = MidiFile.Read(updMidiStream);

    mainMidi.Merge(updMidi);

    if (upgradesMidiPath != null)
    {
      using FileStream? upgMidiStream = new(upgradesMidiPath, FileMode.Open, FileAccess.Read, FileShare.Read);
      if (upgMidiStream == null)
      {
        throw new Exception("An error occurred while trying to open a file stream to the provided main and update MIDI files.");
      }
      MidiFile upgMidi = MidiFile.Read(upgMidiStream);

      mainMidi.Merge(upgMidi);
    }


    mainMidi.Write(outputPath);
  }

  public static string ReturnCreatedFileHash(string outputPath)
  {
    using FileStream? stream = new(outputPath, FileMode.Open, FileAccess.Read, FileShare.Read);
    byte[] hash = SHA1.HashData(stream);

    return Convert.ToBase64String(hash);
  }
}