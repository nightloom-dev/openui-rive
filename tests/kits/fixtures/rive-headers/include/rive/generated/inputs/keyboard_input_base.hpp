// Trimmed from rive-runtime d729d2a3 include/rive/generated/inputs/keyboard_input_base.hpp.
namespace rive
{
class KeyboardInputBase : public UserInput
{
public:
  static const uint16_t typeKey = 664;
  static const uint16_t keyTypePropertyKey = 971;

  bool deserialize(uint16_t propertyKey, BinaryReader& reader) override
  {
    switch (propertyKey)
    {
      case keyTypePropertyKey:
        m_KeyType = CoreUintType::deserialize(reader);
        return true;
    }
    return UserInput::deserialize(propertyKey, reader);
  }
};
} // namespace rive
