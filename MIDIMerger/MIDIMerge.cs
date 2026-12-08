using System.Security.Cryptography;
using Melanchall.DryWetMidi.Core;
using MIDIMerger.ArgParser;
using YARG.Core.Extensions;

namespace MIDIMerger.Core;

public class MIDIMerge
{
  public static int MergeMIDIFiles(string outputPath, string mainMidiPath, string updateMidiPath, string? upgradesMidiPath = null)
  {
    if (!File.Exists(mainMidiPath)) throw new FileNotFoundException($"Provided main MIDI path \"{mainMidiPath}\" does not exists.");
    if (!File.Exists(updateMidiPath)) throw new FileNotFoundException($"Provided update MIDI path \"{updateMidiPath}\" does not exists.");
    if (upgradesMidiPath != null && !File.Exists(upgradesMidiPath)) throw new FileNotFoundException($"Provided upgrade MIDI path \"{upgradesMidiPath}\" does not exists.");

    if (File.Exists(outputPath)) File.Delete(outputPath);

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

    return 0;
  }

  public static async Task<string> ConcatAndHashMIDIFiles(HashOutput encoding, string mainMidiPath, string updateMidiPath, string? upgradesMidiPath = null)
  {
    if (!File.Exists(mainMidiPath)) throw new FileNotFoundException($"Provided main MIDI path \"{mainMidiPath}\" does not exists.");
    if (!File.Exists(updateMidiPath)) throw new FileNotFoundException($"Provided update MIDI path \"{updateMidiPath}\" does not exists.");
    if (upgradesMidiPath != null && !File.Exists(upgradesMidiPath)) throw new FileNotFoundException($"Provided upgrade MIDI path \"{upgradesMidiPath}\" does not exists.");

    using var sha1 = IncrementalHash.CreateHash(HashAlgorithmName.SHA1);

    byte[] buffer = new byte[81920];
    foreach (string? file in new[] { mainMidiPath, updateMidiPath, upgradesMidiPath })
    {
      if (file != null)
      {
        await using var stream = File.OpenRead(file);
        int bytesRead;
        while ((bytesRead = await stream.ReadAsync(buffer)) > 0) sha1.AppendData(buffer, 0, bytesRead);
      }
    }

    byte[] hash = sha1.GetHashAndReset();

    return encoding switch
    {
      HashOutput.Base64Url => Convert.ToBase64String(hash).TrimEnd('=').Replace('+', '-').Replace('/', '_'),
      HashOutput.Hex => Convert.ToHexString(hash).ToLowerInvariant(),
      _ => Convert.ToBase64String(hash),
    };
  }
}