// Trimmed from rive-runtime d729d2a3 include/rive/generated/shapes/paint/solid_color_base.hpp.
namespace rive
{
class SolidColorBase : public Component, public ColorChannelsBase
{
public:
  static const uint16_t typeKey = 18;
  static const uint16_t colorValuePropertyKey = 37;

  bool deserialize(uint16_t propertyKey, BinaryReader& reader) override
  {
    switch (propertyKey)
    {
      case colorValuePropertyKey:
        m_ColorValue = CoreColorType::deserialize(reader);
        return true;
    }
    return Component::deserialize(propertyKey, reader);
  }
};
} // namespace rive
